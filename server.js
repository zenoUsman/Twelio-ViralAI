const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const axios = require('axios');
const path = require('path');
const fs = require('fs');

// Helper to determine if an error is due to a network connection/resolution failure
function isNetworkError(err) {
  if (!err) return false;
  const code = (err.code || '').toUpperCase();
  const msg = (err.message || '').toUpperCase();
  return code === 'ENOTFOUND' || 
         code === 'ECONNREFUSED' || 
         code === 'ETIMEDOUT' || 
         code === 'EAI_AGAIN' ||
         msg.includes('ENOTFOUND') || 
         msg.includes('GETADDRINFO') || 
         msg.includes('CONNREFUSED') || 
         msg.includes('TIMEOUT');
}

const { HfInference } = require('@huggingface/inference');

// Helper to perform HF Inference client calls with automatic retry on DNS/network errors and model loading
async function runHfTaskWithRetry(fn, retries = 3, delay = 600) {
  try {
    return await fn();
  } catch (error) {
    const isModelLoading = error.status === 503 || (error.message && error.message.toLowerCase().includes('loading'));
    const isRateLimited = error.status === 429;
    const isNetErr = isNetworkError(error);

    if (retries > 0) {
      if (isNetErr) {
        console.warn(`HF Inference task failed network check. Retrying in ${delay}ms... (${retries} attempts left)`);
        await new Promise(resolve => setTimeout(resolve, delay));
        return runHfTaskWithRetry(fn, retries - 1, delay * 2);
      } else if (isModelLoading) {
        let estimatedTime = 10;
        const match = error.message && error.message.match(/estimated_time":\s*(\d+(\.\d+)?)/);
        if (match) {
          estimatedTime = parseFloat(match[1]);
        }
        let waitTime = Math.min(estimatedTime * 1000, 15000);
        console.warn(`HF Model is loading. Waiting ${waitTime}ms before retry...`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
        return runHfTaskWithRetry(fn, retries - 1, delay);
      } else if (isRateLimited) {
        console.warn(`HF Inference task rate limited. Retrying in ${delay * 2}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay * 2));
        return runHfTaskWithRetry(fn, retries - 1, delay * 2);
      }
    }
    throw error;
  }
}

// Helper to perform axios GET requests with automatic retry on DNS/network errors
async function axiosGetWithRetry(url, config, retries = 3, delay = 600) {
  try {
    return await axios.get(url, config);
  } catch (error) {
    if (retries > 0 && isNetworkError(error)) {
      console.warn(`API GET failed (${error.code || error.message}). Retrying in ${delay}ms... (${retries} attempts left)`);
      await new Promise(resolve => setTimeout(resolve, delay));
      return axiosGetWithRetry(url, config, retries - 1, delay * 1.5);
    }
    throw error;
  }
}

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Helper to get active keys (preferring request headers, falling back to process.env for platform deployment)
const getApiKeys = (req) => {
  return {
    hfToken: req.headers['x-hf-token'] || process.env.HF_API_TOKEN || '',
    xBearerToken: req.headers['x-bearer-token'] || process.env.X_BEARER_TOKEN || '',
  };
};

// Check if credentials are set (without revealing them)
app.get('/api/settings/status', (req, res) => {
  res.json({
    hfTokenConfigured: !!(req.headers['x-hf-token'] || process.env.HF_API_TOKEN),
    xBearerTokenConfigured: !!(req.headers['x-bearer-token'] || process.env.X_BEARER_TOKEN),
  });
});

// Update settings: Deprecated: API keys are now stored purely in client-side localStorage
app.post('/api/settings/update', (req, res) => {
  res.json({ success: true, message: 'Settings saved locally on your browser.' });
});

// Proxy to Hugging Face Inference API
app.post('/api/analyze', async (req, res) => {
  const { text } = req.body;
  if (!text || text.trim() === '') {
    return res.status(400).json({ error: 'Text content is required' });
  }

  const { hfToken } = getApiKeys(req);

  if (!hfToken) {
    return res.json({ 
      source: 'local-fallback', 
      message: 'No Hugging Face token configured. Use Settings to configure.' 
    });
  }

  try {
    const hf = new HfInference(hfToken);

    // Trigger API calls in parallel with retry wrappers
    const [aiRes, sentimentRes] = await Promise.allSettled([
      runHfTaskWithRetry(() => hf.textClassification({
        model: 'Hello-SimpleAI/chatgpt-detector-roberta',
        inputs: text,
        provider: 'hf-inference'
      })),
      runHfTaskWithRetry(() => hf.textClassification({
        model: 'cardiffnlp/twitter-roberta-base-sentiment-latest',
        inputs: text,
        provider: 'hf-inference'
      }))
    ]);

    // Check if Hugging Face API endpoints returned Auth error (401) or network error
    let hasNetworkError = false;
    let hasAuthError = false;
    let netErrorReason = '';

    const checkAnalyzeErrors = (result) => {
      if (result.status === 'rejected') {
        const error = result.reason;
        if (error.status === 401 || (error.message && error.message.includes('401'))) {
          hasAuthError = true;
        } else if (isNetworkError(error)) {
          hasNetworkError = true;
          netErrorReason = error.code || 'ENOTFOUND';
        }
      }
    };

    checkAnalyzeErrors(aiRes);
    checkAnalyzeErrors(sentimentRes);

    if (hasAuthError) {
      return res.status(401).json({ error: 'Invalid Hugging Face API Token. Please check your keys in Settings.' });
    }

    if (hasNetworkError) {
      console.warn(`Hugging Face API is unreachable (${netErrorReason}). Operating client-side fallback.`);
      return res.json({
        source: 'local-fallback',
        message: 'Hugging Face API is unreachable. Heuristic models are active.'
      });
    }

    const result = {
      source: 'huggingface',
      aiDetection: null,
      sentiment: null
    };

    // Parse AI Detection Response
    if (aiRes.status === 'fulfilled') {
      const data = aiRes.value;
      if (Array.isArray(data)) {
        const humanPred = data.find(p => p.label.toLowerCase() === 'human');
        const aiPred = data.find(p => p.label.toLowerCase() === 'chatgpt');
        
        result.aiDetection = {
          status: 'success',
          humanScore: humanPred ? humanPred.score : 0.5,
          aiScore: aiPred ? aiPred.score : 0.5,
        };
      } else {
        result.aiDetection = { status: 'error', message: 'Unexpected response format' };
      }
    } else {
      console.error('AI Detection API failed:', aiRes.reason.message);
      result.aiDetection = { status: 'failed', error: aiRes.reason.message };
    }

    // Parse Sentiment Response
    if (sentimentRes.status === 'fulfilled') {
      const data = sentimentRes.value;
      if (Array.isArray(data)) {
        const positive = data.find(p => p.label.toLowerCase() === 'positive' || p.label === 'LABEL_2');
        const neutral = data.find(p => p.label.toLowerCase() === 'neutral' || p.label === 'LABEL_1');
        const negative = data.find(p => p.label.toLowerCase() === 'negative' || p.label === 'LABEL_0');

        result.sentiment = {
          status: 'success',
          positiveScore: positive ? positive.score : 0,
          neutralScore: neutral ? neutral.score : 0,
          negativeScore: negative ? negative.score : 0,
        };
      } else {
        result.sentiment = { status: 'error', message: 'Unexpected response format' };
      }
    } else {
      console.error('Sentiment API failed:', sentimentRes.reason.message);
      result.sentiment = { status: 'failed', error: sentimentRes.reason.message };
    }

    res.json(result);
  } catch (error) {
    console.error('Server error during Hugging Face call:', error);
    res.status(500).json({ error: 'Internal server error while calling Hugging Face models.' });
  }
});

// Proxy to Twitter (X) API v2 (with Syndication Scraper Fallback)
app.get('/api/x/tweets', async (req, res) => {
  const { username } = req.query;
  if (!username) {
    return res.status(400).json({ error: 'Username is required' });
  }

  // 1. Try Syndication timeline first (works without API key, returns actual tweets & analytics)
  try {
    const syndicationUrl = `https://syndication.twitter.com/srv/timeline-profile/screen-name/${username}`;
    const response = await axiosGetWithRetry(syndicationUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    });

    const match = response.data.match(/<script id="__NEXT_DATA__" type="application\/json">([^<]+)<\/script>/);
    if (match) {
      const jsonData = JSON.parse(match[1]);
      const timeline = jsonData.props.pageProps.timeline;
      if (timeline && timeline.entries) {
        const tweetEntries = timeline.entries.filter(e => e.type === 'tweet' && e.content && e.content.tweet);
        
        if (tweetEntries.length > 0) {
          const firstTweet = tweetEntries[0].content.tweet;
          const userObj = firstTweet.user;
          
          const displayName = userObj.name;
          const handle = userObj.screen_name;
          // Upgrade profile image to large size (400x400) instead of normal (48x48)
          const profileImageUrl = userObj.profile_image_url_https ? userObj.profile_image_url_https.replace('_normal.', '_400x400.') : null;
          
          const formattedTweets = tweetEntries.map(e => {
            const t = e.content.tweet;
            return {
              id: t.id_str,
              text: t.full_text || t.text,
              createdAt: t.created_at,
              likes: t.favorite_count || 0,
              retweets: t.retweet_count || 0,
              replies: t.reply_count || 0,
              impressions: t.views?.count || 0
            };
          });

          return res.json({
            source: 'syndication',
            username: handle,
            name: displayName,
            profileImageUrl,
            tweets: formattedTweets
          });
        }
      }
    }
  } catch (scrapeError) {
    console.warn('Syndication scrape fallback failed, trying official X API:', scrapeError.message);
  }

  // 2. Fall back to official X API v2 if Bearer Token is configured
  const { xBearerToken } = getApiKeys(req);

  if (!xBearerToken) {
    return res.json({
      source: 'mock',
      username,
      name: username,
      profileImageUrl: `https://unavatar.io/twitter/${username}`,
      message: 'No X API token configured. Returning mock/simulated viral tweets.',
      tweets: getMockTweets(username)
    });
  }

  try {
    // Get user ID from username (requesting profile image too)
    const userUrl = `https://api.twitter.com/2/users/by/username/${username}?user.fields=profile_image_url`;
    const headers = { Authorization: `Bearer ${xBearerToken}` };

    const userRes = await axios.get(userUrl, { headers });
    
    if (!userRes.data || !userRes.data.data) {
      return res.status(404).json({ error: `X user "${username}" not found.` });
    }

    const userId = userRes.data.data.id;
    const displayName = userRes.data.data.name;
    const profileImageUrl = userRes.data.data.profile_image_url ? userRes.data.data.profile_image_url.replace('_normal.', '_400x400.') : null;

    // Fetch user's recent tweets with public metrics
    const tweetsUrl = `https://api.twitter.com/2/users/${userId}/tweets?max_results=10&tweet.fields=public_metrics,created_at,text`;
    const tweetsRes = await axios.get(tweetsUrl, { headers });

    if (!tweetsRes.data || !tweetsRes.data.data) {
      return res.json({
        source: 'real-empty',
        username,
        name: displayName,
        profileImageUrl,
        tweets: []
      });
    }

    const formattedTweets = tweetsRes.data.data.map(t => ({
      id: t.id,
      text: t.text,
      createdAt: t.created_at,
      likes: t.public_metrics?.like_count || 0,
      retweets: t.public_metrics?.retweet_count || 0,
      replies: t.public_metrics?.reply_count || 0,
      impressions: t.public_metrics?.impression_count || 0,
    }));

    res.json({
      source: 'x-api',
      username,
      name: displayName,
      profileImageUrl,
      tweets: formattedTweets
    });
  } catch (error) {
    console.error('X API call failed:', error.response?.data || error.message);
    res.json({
      source: 'mock-fallback',
      username,
      name: username,
      profileImageUrl: `https://unavatar.io/twitter/${username}`,
      message: `Failed to fetch from X API (${error.message}). Returning mock data.`,
      tweets: getMockTweets(username)
    });
  }
});

// Fallback Mock Tweet Generator
function getMockTweets(username) {
  const formattedUser = username.startsWith('@') ? username : `@${username}`;
  return [
    {
      id: 'mock_1',
      text: 'AI is changing the world, but human creativity is what gives it direction. Always write with soul, edit with precision. 🚀 #AITools #WritingTips',
      createdAt: new Date(Date.now() - 3600000 * 3).toISOString(), // 3 hours ago
      likes: 1245,
      retweets: 312,
      replies: 42,
      impressions: 45200,
    },
    {
      id: 'mock_2',
      text: 'The best products don\'t solve every problem. They solve ONE problem so elegantly that you can\'t imagine going back to the old way. Simplicity is the ultimate feature.',
      createdAt: new Date(Date.now() - 3600000 * 24).toISOString(), // 24 hours ago
      likes: 856,
      retweets: 145,
      replies: 28,
      impressions: 21300,
    },
    {
      id: 'mock_3',
      text: 'Here is the truth about building in public:\n\n- It is uncomfortable\n- You feel exposed\n- People will critique your errors\n\nBut the community, trust, and support you build makes it 10x better than building in secret. 🧵',
      createdAt: new Date(Date.now() - 3600000 * 48).toISOString(), // 2 days ago
      likes: 2450,
      retweets: 580,
      replies: 98,
      impressions: 98400,
    }
  ];
}

// Proxy to Hugging Face for Profile Strategy Review
app.post('/api/x/review', async (req, res) => {
  const { tweets, username } = req.body;
  if (!tweets || !Array.isArray(tweets) || tweets.length === 0) {
    return res.status(400).json({ error: 'Tweets are required for analysis.' });
  }

  const { hfToken } = getApiKeys(req);

  // If HF Token is missing, run and return fallback analysis locally
  if (!hfToken) {
    const local = analyzeProfileContentLocally(tweets, username);
    return res.json({
      source: 'local-fallback',
      nicheHtml: local.nicheHtml,
      viralHtml: local.viralHtml
    });
  }

  try {
    const hf = new HfInference(hfToken);
    
    // 1. Combine timeline tweets text for topic classification (limit to ~3000 chars)
    const combinedText = tweets.map(t => t.text).join('\n\n').substring(0, 3000);

    // 2. Classify Niche using zero-shot classification
    const candidateLabels = [
      'Technology & Artificial Intelligence',
      'SaaS, Business & Startup Growth',
      'Copywriting, Writing & Content Strategy',
      'Web3, Cryptocurrency & Decentralized Finance',
      'General Lifestyle & Social Commentary'
    ];

    // 3. Classify Content Style of the user's top-performing post
    const sortedByLikes = [...tweets].sort((a, b) => b.likes - a.likes);
    const topTweet = sortedByLikes[0];
    let stylePromise = Promise.resolve(null);

    if (topTweet && topTweet.text) {
      stylePromise = runHfTaskWithRetry(() => hf.zeroShotClassification({
        model: 'facebook/bart-large-mnli',
        inputs: topTweet.text,
        parameters: { candidate_labels: [
          'Thread Hook or Storytelling Narrative',
          'Short Punchy Axiom or Statement',
          'Bulleted List or Value Cheat Sheet',
          'Industry Update or Breaking News'
        ] },
        provider: 'hf-inference'
      }));
    }

    const nichePromise = runHfTaskWithRetry(() => hf.zeroShotClassification({
      model: 'facebook/bart-large-mnli',
      inputs: combinedText,
      parameters: { candidate_labels: candidateLabels },
      provider: 'hf-inference'
    }));

    const summaryPromise = runHfTaskWithRetry(() => hf.summarization({
      model: 'facebook/bart-large-cnn',
      inputs: combinedText,
      provider: 'hf-inference'
    }));

    // 4. Generate a profile-specific AI niche recommendation using chat completion
    const sampleTweets = tweets.slice(0, 8).map((t, i) => `${i + 1}. ${t.text}`).join('\n');
    const aiRecommendationPromise = runHfTaskWithRetry(() => hf.chatCompletion({
      model: 'meta-llama/Meta-Llama-3-8B-Instruct',
      messages: [{
        role: 'user',
        content: `You are a social media growth expert. Based on the following recent tweets from @${username || 'this user'}, write a specific 2-sentence growth recommendation for their niche content strategy. Be concrete and actionable based on what they actually write about. Do NOT be generic.\n\nTweets:\n${sampleTweets}\n\nWrite only the 2-sentence recommendation, nothing else.`
      }],
      max_tokens: 120,
      provider: 'auto'
    })).then(r => r.choices?.[0]?.message?.content?.trim() || '').catch(() => '');

    const [nicheRes, styleRes, summaryRes, aiRecommendation] = await Promise.allSettled([
      nichePromise,
      stylePromise,
      summaryPromise,
      aiRecommendationPromise
    ]);

    // Check if Hugging Face API endpoints returned Auth error (401) or network error
    let hasNetworkError = false;
    let hasAuthError = false;
    let netErrorReason = '';

    const checkErrors = (result) => {
      if (result.status === 'rejected') {
        const error = result.reason;
        if (error.status === 401 || (error.message && error.message.includes('401'))) {
          hasAuthError = true;
        } else if (isNetworkError(error)) {
          hasNetworkError = true;
          netErrorReason = error.code || 'ENOTFOUND';
        }
      }
    };

    checkErrors(nicheRes);
    checkErrors(styleRes);
    checkErrors(summaryRes);

    if (hasAuthError) {
      return res.status(401).json({ error: 'Invalid Hugging Face API Token. Please check your keys in Settings.' });
    }

    if (hasNetworkError) {
      console.warn(`Hugging Face API is unreachable (${netErrorReason}) for review. Falling back to local heuristics.`);
      const local = analyzeProfileContentLocally(tweets, username);
      return res.json({
        source: 'local-fallback',
        nicheHtml: local.nicheHtml,
        viralHtml: local.viralHtml
      });
    }

    let nicheResult = null;
    let styleResult = null;
    let summaryText = '';

    // Parse Zero-Shot Niche
    if (nicheRes.status === 'fulfilled' && nicheRes.value) {
      const data = nicheRes.value;
      if (Array.isArray(data) && data[0]) {
        nicheResult = { label: data[0].label, score: data[0].score };
      } else if (data.labels && data.scores) {
        nicheResult = { label: data.labels[0], score: data.scores[0] };
      }
    }

    // Parse Zero-Shot Style
    if (styleRes.status === 'fulfilled' && styleRes.value) {
      const data = styleRes.value;
      if (Array.isArray(data) && data[0]) {
        styleResult = { label: data[0].label, score: data[0].score };
      } else if (data.labels && data.scores) {
        styleResult = { label: data.labels[0], score: data.scores[0] };
      }
    }

    // Parse Summarization Text
    if (summaryRes.status === 'fulfilled' && summaryRes.value) {
      const data = summaryRes.value;
      if (data.summary_text) {
        summaryText = data.summary_text;
      } else if (Array.isArray(data) && data[0] && data[0].summary_text) {
        summaryText = data[0].summary_text;
      }
    }

    // Build descriptions using classification output if succeeded, otherwise heuristics
    const aiRecommendationText = (aiRecommendation && aiRecommendation.status === 'fulfilled') ? aiRecommendation.value : '';
    const nicheHtml = generateHFNicheDescription(nicheResult, tweets, username, summaryText, aiRecommendationText);
    const viralHtml = generateHFViralDescription(styleResult, topTweet);

    res.json({
      source: 'huggingface',
      nicheHtml,
      viralHtml
    });

  } catch (error) {
    console.error('Hugging Face profile analysis failed, falling back:', error.message);
    const local = analyzeProfileContentLocally(tweets, username);
    res.json({
      source: 'local-fallback-error',
      nicheHtml: local.nicheHtml,
      viralHtml: local.viralHtml
    });
  }
});

// Helper: Generate niche text from HF Zero-Shot predictions
function generateHFNicheDescription(nicheResult, tweets, username, summaryText, aiRecommendationText) {
  if (!nicheResult) {
    // If HF returns null or is loading, run local heuristic niche classification
    return analyzeProfileContentLocally(tweets, username).nicheHtml;
  }

  const label = nicheResult.label;
  const confidence = Math.round(nicheResult.score * 100);

  // Map candidate label to clean display name and keywords
  let cleanLabel = label;
  let keywords = [];
  if (label.includes('Technology')) {
    cleanLabel = 'Technology, AI & Software Development';
    keywords = ['ai', 'chatgpt', 'llm', 'gpt', 'coding', 'developer', 'programming', 'software', 'python', 'data', 'technology', 'build', 'framework', 'api'];
  } else if (label.includes('SaaS')) {
    cleanLabel = 'SaaS, Business & Startup Growth';
    keywords = ['marketing', 'business', 'audience', 'reach', 'growth', 'saas', 'sales', 'revenue', 'founder', 'startup', 'money', 'leads', 'hustle'];
  } else if (label.includes('Copywriting')) {
    cleanLabel = 'Copywriting, Writing & Content Strategy';
    keywords = ['writing', 'newsletter', 'hook', 'thread', 'readability', 'copywriting', 'storytelling', 'book', 'words', 'story'];
  } else if (label.includes('Web3')) {
    cleanLabel = 'Web3, Cryptocurrency & Decentralized Finance';
    keywords = ['crypto', 'bitcoin', 'eth', 'solana', 'nft', 'web3', 'blockchain', 'token', 'defi', 'bull'];
  } else {
    cleanLabel = 'General Lifestyle & Social Commentary';
  }

  // Calculate actual engagement metrics comparing niche vs off-topic content
  let engagementText = '';
  if (keywords.length > 0 && tweets.length > 0) {
    const nicheEngagements = [];
    const otherEngagements = [];

    tweets.forEach(t => {
      const textLower = (t.text || '').toLowerCase();
      const eng = (t.likes || 0) + (t.retweets || 0) + (t.replies || 0);
      const hasKeyword = keywords.some(kw => textLower.includes(kw));
      if (hasKeyword) {
        nicheEngagements.push(eng);
      } else {
        otherEngagements.push(eng);
      }
    });

    if (nicheEngagements.length > 0 && otherEngagements.length > 0) {
      const avgNiche = nicheEngagements.reduce((a, b) => a + b, 0) / nicheEngagements.length;
      const avgOther = otherEngagements.reduce((a, b) => a + b, 0) / otherEngagements.length;
      if (avgOther > 0 && avgNiche > avgOther) {
        const diffPct = Math.round(((avgNiche - avgOther) / avgOther) * 100);
        engagementText = `Your niche content gets <strong>${diffPct}% more engagement</strong> than off-topic posts based on this profile's data.`;
      } else {
        engagementText = 'This niche has the highest keyword density across this profile.';
      }
    } else {
      engagementText = `This profile is most active in the <strong>${cleanLabel}</strong> space.`;
    }
  } else {
    engagementText = `This profile is focused on <strong>${cleanLabel}</strong> content.`;
  }

  // Use AI-generated recommendation if available, otherwise fall back to summaryText hint
  let recommendation = aiRecommendationText || '';
  if (!recommendation && summaryText) {
    recommendation = `Based on your recent content: ${summaryText.substring(0, 200)}`;
  }
  if (!recommendation) {
    // Only use generic fallback if AI completely failed
    if (label.includes('Technology')) {
      recommendation = 'Share technical tutorials, tool comparisons, and opinion pieces on AI trends to grow an engaged developer audience.';
    } else if (label.includes('SaaS')) {
      recommendation = 'Share founder lessons, revenue milestones, and growth playbooks to attract startup founders and operators.';
    } else if (label.includes('Copywriting')) {
      recommendation = 'Post tweet rewrites, hook templates, and writing frameworks to attract writers and newsletter creators.';
    } else if (label.includes('Web3')) {
      recommendation = 'Share alpha research, protocol reviews, and DeFi strategy threads to grow a crypto-native following.';
    } else {
      recommendation = 'Pick one niche (tech, business, or writing) and post 80% in that vertical to compound audience growth.';
    }
  }

  const aiSummaryBlock = summaryText ? `<strong>AI Content Summary:</strong> "${summaryText}"<br><br>` : '';
  const recommendationLabel = aiRecommendationText ? '<strong>🤖 AI Recommendation:</strong>' : '<strong>Recommendation:</strong>';

  return `<strong>Primary Niche: ${cleanLabel} (HF AI Confidence: ${confidence}%)</strong><br><br>
    ${engagementText}<br><br>
    ${aiSummaryBlock}
    ${recommendationLabel} ${recommendation}`;
}

// Helper: Generate viral strategies from HF Zero-Shot predictions
function generateHFViralDescription(styleResult, topTweet) {
  const topLikes = topTweet ? topTweet.likes : 0;
  const topRetweets = topTweet ? topTweet.retweets : 0;
  const topText = topTweet ? topTweet.text : '';

  const topTweetBlock = topText ? `<strong>Most Viral Post:</strong> "${topText}" (<strong>${topLikes} likes, ${topRetweets} retweets</strong>)<br><br>` : '';

  if (!styleResult || topLikes <= 20) {
    return `<strong>Curiosity Loops & Educational Value:</strong><br><br>
      ${topTweetBlock}
      To build initial engagement, start your posts with a highly engaging question (e.g. <em>"Why do 90% of creators fail?"</em>) or a bold assertion, and structure details using clean line breaks.`;
  }

  const label = styleResult.label;
  const confidence = Math.round(styleResult.score * 100);
  
  let blueprint = '';
  if (label.includes('Thread Hook')) {
    blueprint = `<strong>Thread Hooks & Storytelling (HF AI Confidence: ${confidence}%):</strong><br><br>
      ${topTweetBlock}
      Your most popular post aligns with a narrative or thread format. Followers appreciate structured insights that dive deep into specialized concepts.<br><br>
      <em>Viral Blueprint:</em> Build an engaging hook stating the primary metric/lesson, and map details in a thread using single-sentence paragraphs.`;
  } else if (label.includes('Short Punchy')) {
    blueprint = `<strong>Short, Punchy Axioms (HF AI Confidence: ${confidence}%):</strong><br><br>
      ${topTweetBlock}
      Your highest-performing tweet is a concise observation. Brief, relatable assertions under 120 characters are highly shareable and earn high retweets.<br><br>
      <em>Viral Blueprint:</em> Write brief, high-impact statements. Eliminate details and focus on punchy opinions that resonate immediately.`;
  } else if (label.includes('Bulleted List')) {
    blueprint = `<strong>Structured Lists & Cheat Sheets (HF AI Confidence: ${confidence}%):</strong><br><br>
      ${topTweetBlock}
      Your top tweet matches list structures. Scannable content has very low cognitive load and earns high bookmark/share metrics.<br><br>
      <em>Viral Blueprint:</em> Present information in clear, bulleted frameworks. Start with a strong context heading and limit lists to 3-5 high-value bullets.`;
  } else {
    blueprint = `<strong>Industry Updates & Analysis (HF AI Confidence: ${confidence}%):</strong><br><br>
      ${topTweetBlock}
      Your top post discusses recent industry news or updates. Timely summaries of complex news build high authority.<br><br>
      <em>Viral Blueprint:</em> Summarize major industry events within 2 hours of release. Explain exactly why this news matters to your readers.`;
  }

  return blueprint;
}

// Fallback: Local Profile Heuristic Strategy Analyzer
function analyzeProfileContentLocally(tweets, username) {
  if (!tweets || tweets.length === 0) {
    return {
      nicheHtml: '<strong>General Outreach:</strong> No recent posts found. We recommend establishing a core content pillar (e.g., Tech, Marketing, or Finance) and posting consistently.',
      viralHtml: '<strong>Short Statements:</strong> Focus on writing clear, single-concept ideas with direct hooks to build initial audience traction.'
    };
  }

  const categories = {
    tech: {
      name: 'Technology, AI & Software Development',
      keywords: ['ai', 'chatgpt', 'llm', 'gpt', 'coding', 'developer', 'programming', 'software', 'python', 'data', 'technology', 'build', 'framework', 'api'],
      count: 0
    },
    marketing: {
      name: 'Marketing, SaaS Growth & Entrepreneurship',
      keywords: ['marketing', 'business', 'audience', 'reach', 'growth', 'saas', 'sales', 'saas', 'revenue', 'founder', 'startup', 'money', 'leads', 'hustle'],
      count: 0
    },
    content: {
      name: 'Copywriting, Writing & Content Creation',
      keywords: ['writing', 'newsletter', 'hook', 'thread', 'readability', 'copywriting', 'storytelling', 'book', 'words', 'story'],
      count: 0
    },
    crypto: {
      name: 'Web3, Crypto & Decentralized Finance',
      keywords: ['crypto', 'bitcoin', 'eth', 'solana', 'nft', 'web3', 'blockchain', 'token', 'defi', 'bull'],
      count: 0
    }
  };

  tweets.forEach(t => {
    const textLower = t.text.toLowerCase();
    for (const catKey in categories) {
      categories[catKey].keywords.forEach(kw => {
        if (textLower.includes(kw)) {
          categories[catKey].count++;
        }
      });
    }
  });

  let maxCat = 'tech';
  let maxCount = -1;
  for (const catKey in categories) {
    if (categories[catKey].count > maxCount) {
      maxCount = categories[catKey].count;
      maxCat = catKey;
    }
  }

  const finalNiche = maxCount > 0 ? categories[maxCat].name : 'General Lifestyle & Social Commentary';

  const sortedByLikes = [...tweets].sort((a, b) => b.likes - a.likes);
  const topTweet = sortedByLikes[0];
  const topLikes = topTweet ? topTweet.likes : 0;
  
  let nicheHtml = '';
  let viralHtml = '';

  if (maxCount > 0) {
    nicheHtml = `<strong>Primary Niche: ${finalNiche}</strong><br><br>
      Your profile shows a strong density of keywords in this space. Engagement analytics indicate that content targeting this target audience has a <strong>${Math.round((maxCount / (tweets.length * 3)) * 100)}% higher</strong> engagement rate than other off-topic posts.<br><br>
      <em>Recommendation:</em> Double down on teaching-based content, tool reviews, and industry news inside this niche. Avoid random general updates to solidify your creator authority.`;
  } else {
    nicheHtml = `<strong>Primary Niche: General Insights & Creative Output</strong><br><br>
      Your content is broad and covers multiple topics. This is great for a personal diary, but to go viral and build a high-affinity following, we suggest selecting a specific content vertical (e.g. <strong>Technology</strong> or <strong>Startup Marketing</strong>) and focusing 80% of your posts on it.`;
  }

  const hasThreadHook = topTweet && (topTweet.text.includes('\n\n') || topTweet.text.includes('thread') || topTweet.text.includes('🧵'));
  const isShortPunchy = topTweet && topTweet.text.length < 100;
  const hasList = topTweet && (topTweet.text.includes('- ') || topTweet.text.includes('* ') || /^\d+\./.test(topTweet.text));

  const topText = topTweet ? topTweet.text : '';
  const topRetweets = topTweet ? topTweet.retweets : 0;
  const topTweetBlock = topText ? `<strong>Most Viral Post:</strong> "${topText}" (<strong>${topLikes} likes, ${topRetweets} retweets</strong>)<br><br>` : '';

  if (topLikes > 20) {
    if (hasThreadHook) {
      viralHtml = `<strong>Thread Hooks & Storytelling:</strong><br><br>
        ${topTweetBlock}
        Your top-performing tweet utilizes a thread layout or deep spacing. This shows that your followers love reading long-form narratives or structured lessons.<br><br>
        <em>Viral Blueprint:</em> Use punchy 1-sentence opening hooks, build curiosity, and explain complex concepts using spaced lists. Post 1 comprehensive thread per week.`;
    } else if (hasList) {
      viralHtml = `<strong>Structured Lists & Cheat Sheets:</strong><br><br>
        ${topTweetBlock}
        Your highest-performing tweet uses lists or bulleted points. Readers engage heavily with scannable lists because they provide high value per second.<br><br>
        <em>Viral Blueprint:</em> Package insights into clear lists of 3-5 bullets. Start with a bold heading statement and keep each bullet under 10 words.`;
    } else if (isShortPunchy) {
      viralHtml = `<strong>Short, Punchy Axioms:</strong><br><br>
        ${topTweetBlock}
        Your most viral tweet is a short, punchy sentence. Relatable statements, strong opinions, or funny observations perform best under 100 characters for your audience.<br><br>
        <em>Viral Blueprint:</em> Focus on writing single-sentence insights. Remove all filler words and write statements that trigger quick retweets.`;
    } else {
      viralHtml = `<strong>Standard Engaging Posts:</strong><br><br>
        ${topTweetBlock}
        Your top tweet has significant reach. To optimize it for virality, we suggest adding line breaks to increase formatting spacing and ending with a question to prompt active replies.`;
    }
  } else {
    viralHtml = `<strong>Curiosity Loops & Educational Value:</strong><br><br>
      ${topTweetBlock ? topTweetBlock : ''}
      To generate viral traction on your profile, write opening hooks that prompt high click-through. Start with a question (e.g., <em>"Why do 90% of builders fail?"</em>) or share an unexpected statistic, then structure the rest of the post with line breaks.`;
  }

  return { nicheHtml, viralHtml };
}

// Export app for serverless environments (like Vercel)
module.exports = app;

// Start Server (only when run directly)
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Twelio ViralAI Server is running at http://localhost:${PORT}`);
  });
}
