// Wait for DOM content to load
document.addEventListener('DOMContentLoaded', () => {
  // Initialize Lucide icons
  lucide.createIcons();

  /* ==========================================================================
     Toast Notification Helper
     ========================================================================== */
  function showToast(message, type = 'info', duration = 5000) {
    const container = document.getElementById('toast-container');
    if (!container) return null;

    const toast = document.createElement('div');
    toast.className = `toast-notification toast-${type}`;
    
    let iconName = 'info';
    if (type === 'success') iconName = 'check-circle-2';
    else if (type === 'error') iconName = 'alert-triangle';
    else if (type === 'loading') iconName = 'loader';
    
    let closeBtnHtml = '';
    if (type === 'success' || type === 'error' || type === 'info') {
      closeBtnHtml = `<button class="toast-close-btn" aria-label="Close" title="Close"><i data-lucide="x"></i></button>`;
    }
    
    toast.innerHTML = `
      <i data-lucide="${iconName}"></i>
      <span>${message}</span>
      ${closeBtnHtml}
    `;
    
    container.appendChild(toast);
    lucide.createIcons();

    let dismissTimeoutId = null;

    const dismiss = () => {
      if (dismissTimeoutId) {
        clearTimeout(dismissTimeoutId);
        dismissTimeoutId = null;
      }
      toast.classList.add('hide');
      setTimeout(() => {
        toast.remove();
      }, 300);
    };

    const setupCloseButton = () => {
      const closeBtn = toast.querySelector('.toast-close-btn');
      if (closeBtn) {
        closeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          dismiss();
        });
      }
    };

    setupCloseButton();

    const startDismissTimer = (time) => {
      if (dismissTimeoutId) {
        clearTimeout(dismissTimeoutId);
      }
      if (type !== 'loading' && time > 0) {
        dismissTimeoutId = setTimeout(dismiss, time);
      }
    };

    startDismissTimer(duration);

    return {
      dismiss,
      update: (newMessage, newType, newDuration) => {
        let activeDuration = newDuration !== undefined ? newDuration : (duration > 0 ? duration : 5000);
        
        toast.className = `toast-notification toast-${newType}`;
        let newIconName = 'info';
        if (newType === 'success') newIconName = 'check-circle-2';
        else if (newType === 'error') newIconName = 'alert-triangle';
        else if (newType === 'loading') newIconName = 'loader';
        
        let newCloseBtnHtml = '';
        if (newType === 'success' || newType === 'error' || newType === 'info') {
          newCloseBtnHtml = `<button class="toast-close-btn" aria-label="Close" title="Close"><i data-lucide="x"></i></button>`;
        }

        toast.innerHTML = `
          <i data-lucide="${newIconName}"></i>
          <span>${newMessage}</span>
          ${newCloseBtnHtml}
        `;
        lucide.createIcons();
        setupCloseButton();
        
        if (newType !== 'loading') {
          startDismissTimer(activeDuration);
        } else {
          if (dismissTimeoutId) {
            clearTimeout(dismissTimeoutId);
            dismissTimeoutId = null;
          }
        }
      }
    };
  }

  // Navigation state & elements
  const navItems = document.querySelectorAll('.nav-item');
  const contentViews = document.querySelectorAll('.content-view');
  const pageTitle = document.getElementById('page-title');
  const pageSubtitle = document.getElementById('page-subtitle');
  
  // Mobile sidebar toggle
  const mobileToggle = document.getElementById('mobile-sidebar-toggle');
  const sidebar = document.getElementById('sidebar');

  // Input view elements
  const contentInput = document.getElementById('content-input');
  const charCounter = document.getElementById('char-counter');
  const presetButtons = document.querySelectorAll('.preset-btn');
  const btnPaste = document.getElementById('btn-paste-content');
  const btnClear = document.getElementById('btn-clear-content');
  const btnAnalyze = document.getElementById('btn-analyze');
  const resultsSection = document.getElementById('results-section');

  // Overlay modal elements
  const btnQuickSettings = document.getElementById('btn-quick-settings');
  const quickSettingsModal = document.getElementById('quick-settings-modal');
  const btnCloseModal = document.getElementById('btn-close-modal');
  const modalHfTokenInput = document.getElementById('modal-hf-token');
  const modalXTokenInput = document.getElementById('modal-x-token');
  const btnSaveModalSettings = document.getElementById('btn-save-modal-settings');

  // API settings form elements (settings page)
  const settingsForm = document.getElementById('settings-form');
  const inputHfToken = document.getElementById('input-hf-token');
  const inputXToken = document.getElementById('input-x-token');
  const togglePasswordBtns = document.querySelectorAll('.btn-toggle-password');
  const sidebarApiStatus = document.getElementById('api-status-indicator');
  const btnDeleteSettings = document.getElementById('btn-delete-settings');
  const btnDeleteModalSettings = document.getElementById('btn-delete-modal-settings');

  // X Feed elements
  const xUsernameInput = document.getElementById('x-username-input');
  const btnFetchFeed = document.getElementById('btn-fetch-feed');
  const accountSummary = document.getElementById('account-summary');
  const tweetsContainer = document.getElementById('tweets-container');
  const tweetsList = document.getElementById('tweets-list');
  const feedApiNotice = document.getElementById('feed-api-notice');

  // Application session variables
  let currentPlatformLimit = 280;
  let currentTweetsData = [];
  let sessionKeys = {
    hfToken: localStorage.getItem('hf_token') || '',
    xBearerToken: localStorage.getItem('x_bearer_token') || ''
  };

  // Sync settings inputs with session keys
  inputHfToken.value = sessionKeys.hfToken;
  inputXToken.value = sessionKeys.xBearerToken;
  modalHfTokenInput.value = sessionKeys.hfToken;
  modalXTokenInput.value = sessionKeys.xBearerToken;

  // Initial check of backend settings status
  checkApiStatus();

  /* ==========================================================================
     Navigation & Tab Handling
     ========================================================================== */
  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const targetId = item.getAttribute('data-target');
      
      // Update active nav item
      navItems.forEach(nav => nav.classList.remove('active'));
      item.classList.add('active');

      // Update active view
      contentViews.forEach(view => view.classList.remove('active'));
      document.getElementById(targetId).classList.add('active');

      // Update header titles
      if (targetId === 'analyzer-view') {
        pageTitle.textContent = 'Content Analyzer';
        pageSubtitle.textContent = 'Verify virality potential and check AI generation of your posts.';
      } else if (targetId === 'feed-view') {
        pageTitle.textContent = 'X Feed Insights';
        pageSubtitle.textContent = 'Evaluate performance and virality patterns of published tweets.';
      } else if (targetId === 'settings-view') {
        pageTitle.textContent = 'API Connection Settings';
        pageSubtitle.textContent = 'Integrate Hugging Face and X APIs for higher accuracy analysis.';
      }

      // Close mobile sidebar if open
      if (window.innerWidth <= 768) {
        sidebar.classList.remove('mobile-active');
        document.getElementById('sidebar-overlay').classList.remove('active');
      }
    });
  });

  // Mobile sidebar toggle click
  mobileToggle.addEventListener('click', () => {
    sidebar.classList.toggle('mobile-active');
    document.getElementById('sidebar-overlay').classList.toggle('active');
  });

  // Close sidebar on tapping main content when mobile sidebar is active
  document.querySelector('.main-content').addEventListener('click', (e) => {
    if (window.innerWidth <= 768 && sidebar.classList.contains('mobile-active') && !e.target.closest('#mobile-sidebar-toggle') && !e.target.closest('#sidebar')) {
      sidebar.classList.remove('mobile-active');
      document.getElementById('sidebar-overlay').classList.remove('active');
    }
  });

  // Close sidebar on clicking backdrop overlay
  document.getElementById('sidebar-overlay').addEventListener('click', () => {
    sidebar.classList.remove('mobile-active');
    document.getElementById('sidebar-overlay').classList.remove('active');
  });

  /* ==========================================================================
     Password visibility toggles
     ========================================================================== */
  togglePasswordBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-target');
      const input = document.getElementById(targetId);
      const icon = btn.querySelector('i');
      
      if (input.type === 'password') {
        input.type = 'text';
        icon.setAttribute('data-lucide', 'eye-off');
      } else {
        input.type = 'password';
        icon.setAttribute('data-lucide', 'eye');
      }
      lucide.createIcons();
    });
  });

  // Initialize default character limit constraint
  contentInput.maxLength = currentPlatformLimit;

  /* ==========================================================================
     Preset Platform buttons
     ========================================================================== */
  presetButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      presetButtons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      
      currentPlatformLimit = parseInt(btn.getAttribute('data-limit'));
      const type = btn.getAttribute('data-type');
      
      // Dynamically update the textarea maxLength attribute
      contentInput.maxLength = currentPlatformLimit;
      
      // Update limit indicator and placeholders
      updateCharCount();
      
      if (type === 'tweet') {
        contentInput.placeholder = 'Write a punchy tweet here (under 280 chars)...';
      } else if (type === 'thread') {
        contentInput.placeholder = 'Start your viral thread hook here. Hook details will be analyzed specifically...';
      } else if (type === 'linkedin') {
        contentInput.placeholder = 'Paste your LinkedIn post here. Make sure to structure with line breaks for readability...';
      } else {
        contentInput.placeholder = 'Paste longer content here for general virality evaluation...';
      }
    });
  });

  // Char count update
  function updateCharCount() {
    let len = contentInput.value.length;
    if (len > currentPlatformLimit) {
      contentInput.value = contentInput.value.substring(0, currentPlatformLimit);
      len = currentPlatformLimit;
      showToast(`Content truncated to match the ${currentPlatformLimit} character limit.`, 'info');
    }
    
    charCounter.textContent = `${len} / ${currentPlatformLimit}`;
    
    if (len >= currentPlatformLimit) {
      charCounter.classList.add('limit-reached');
    } else {
      charCounter.classList.remove('limit-reached');
    }
  }

  contentInput.addEventListener('input', updateCharCount);

  // Clear & Paste buttons
  btnClear.addEventListener('click', () => {
    contentInput.value = '';
    updateCharCount();
    contentInput.focus();
  });

  btnPaste.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      contentInput.value = text;
      updateCharCount();
    } catch (err) {
      alert('Unable to paste directly. Please use Ctrl+V/Cmd+V to paste into the text area.');
    }
  });

  /* ==========================================================================
     API Credentials Config Saving
     ========================================================================== */
  async function checkApiStatus() {
    try {
      // Pass tokens in request headers if saved in browser session
      const headers = {
        'x-hf-token': sessionKeys.hfToken,
        'x-bearer-token': sessionKeys.xBearerToken
      };
      
      const response = await fetch('/api/settings/status', { headers });
      const data = await response.json();
      
      const isConfigured = data.hfTokenConfigured || sessionKeys.hfToken;
      
      if (isConfigured) {
        sidebarApiStatus.className = 'api-status-badge';
        sidebarApiStatus.querySelector('.status-label').textContent = 'AI Models Connected';
        feedApiNotice.style.display = 'none';
      } else {
        sidebarApiStatus.className = 'api-status-badge is-fallback';
        sidebarApiStatus.querySelector('.status-label').textContent = 'Local Heuristic Mode';
        feedApiNotice.style.display = 'flex';
      }
    } catch (error) {
      console.warn('Backend settings query failed. Operating client-side fallback status.');
    }
  }

  // Handle main settings submit
  settingsForm.addEventListener('submit', (e) => {
    e.preventDefault();
    
    const hfToken = inputHfToken.value.trim();
    const xBearerToken = inputXToken.value.trim();
    
    // Save to local storage
    localStorage.setItem('hf_token', hfToken);
    localStorage.setItem('x_bearer_token', xBearerToken);
    sessionKeys.hfToken = hfToken;
    sessionKeys.xBearerToken = xBearerToken;

    // Sync modal fields
    modalHfTokenInput.value = hfToken;
    modalXTokenInput.value = xBearerToken;

    showToast('API credentials saved successfully in browser local storage.', 'success');
    checkApiStatus();
  });

  // Modal open/close actions
  btnQuickSettings.addEventListener('click', () => {
    quickSettingsModal.classList.add('active');
  });

  btnCloseModal.addEventListener('click', () => {
    quickSettingsModal.classList.remove('active');
  });

  quickSettingsModal.addEventListener('click', (e) => {
    if (e.target === quickSettingsModal) {
      quickSettingsModal.classList.remove('active');
    }
  });

  btnSaveModalSettings.addEventListener('click', () => {
    const hfToken = modalHfTokenInput.value.trim();
    const xBearerToken = modalXTokenInput.value.trim();
    
    localStorage.setItem('hf_token', hfToken);
    localStorage.setItem('x_bearer_token', xBearerToken);
    sessionKeys.hfToken = hfToken;
    sessionKeys.xBearerToken = xBearerToken;

    // Sync main page fields
    inputHfToken.value = hfToken;
    inputXToken.value = xBearerToken;

    showToast('API keys updated in local storage.', 'success');

    quickSettingsModal.classList.remove('active');
    checkApiStatus();
  });

  // Handle deleting settings from local storage
  function deleteSettings() {
    localStorage.removeItem('hf_token');
    localStorage.removeItem('x_bearer_token');
    sessionKeys.hfToken = '';
    sessionKeys.xBearerToken = '';

    inputHfToken.value = '';
    inputXToken.value = '';
    modalHfTokenInput.value = '';
    modalXTokenInput.value = '';

    showToast('API keys deleted successfully from your browser\'s local storage.', 'success');
    checkApiStatus();
  }

  if (btnDeleteSettings) {
    btnDeleteSettings.addEventListener('click', deleteSettings);
  }

  if (btnDeleteModalSettings) {
    btnDeleteModalSettings.addEventListener('click', () => {
      deleteSettings();
      quickSettingsModal.classList.remove('active');
    });
  }


  /* ==========================================================================
     Content Analyzer Engine
     ========================================================================== */
  btnAnalyze.addEventListener('click', async () => {
    const text = contentInput.value.trim();
    if (!text) {
      showToast('Please enter some text content to analyze.', 'error');
      return;
    }

    // Go-off effect for the button
    btnAnalyze.classList.add('go-off');

    const analyzeToast = showToast('Analyzing draft content...', 'loading', 0);
    const loadingStateCard = document.getElementById('analysis-loading-state');

    // Show central loader, hide results card
    loadingStateCard.classList.remove('hidden');
    resultsSection.classList.add('hidden');
    
    // Smooth scroll down to results section on mobile
    if (window.innerWidth <= 768) {
      loadingStateCard.scrollIntoView({ behavior: 'smooth' });
    }

    try {
      // 1. Call API analyzer endpoint
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'x-hf-token': sessionKeys.hfToken
        },
        body: JSON.stringify({ text })
      });

      const resData = await response.json();
      
      // Hide loader, show results card
      loadingStateCard.classList.add('hidden');
      resultsSection.classList.remove('hidden');
      
      // Restore the analyze button
      btnAnalyze.classList.remove('go-off');
      
      if (resData.error) {
        analyzeToast.update(`Analysis failed: ${resData.error}`, 'error');
      } else {
        analyzeToast.update('Analysis complete!', 'success');
      }
      
      // Check if HuggingFace calls succeeded, otherwise run client-side heuristic engines
      let aiDetectionResults = null;
      let sentimentResults = null;

      if (resData.source === 'huggingface') {
        if (resData.aiDetection && resData.aiDetection.status === 'success') {
          aiDetectionResults = {
            humanScore: resData.aiDetection.humanScore,
            aiScore: resData.aiDetection.aiScore
          };
        } else if (resData.aiDetection && resData.aiDetection.status === 'loading') {
          console.warn(`HF AI detection model is loading, using local heuristics fallback.`);
        }
        
        if (resData.sentiment && resData.sentiment.status === 'success') {
          sentimentResults = {
            positive: resData.sentiment.positiveScore,
            neutral: resData.sentiment.neutralScore,
            negative: resData.sentiment.negativeScore
          };
        }
      }

      // Run Local Analysis Engine for metrics and fill fallback values if APIs failed/omitted
      const localEvaluation = evaluateContentLocally(text);

      // Populate AI Detector Panel
      renderAiDetection(aiDetectionResults || localEvaluation.aiDetection);

      // Populate Metrics and Sentiment Panels
      renderMetricsAndSentiment(localEvaluation, sentimentResults);

      // Calculate final combined Virality Rating and render Dial
      renderViralityDial(localEvaluation, sentimentResults);

      // Generate and Render recommendations
      renderRecommendations(localEvaluation, aiDetectionResults || localEvaluation.aiDetection, sentimentResults);

    } catch (error) {
      console.error('Error during text analysis query:', error);
      
      // Hide loader, show results card
      loadingStateCard.classList.add('hidden');
      resultsSection.classList.remove('hidden');
      
      // Restore the analyze button
      btnAnalyze.classList.remove('go-off');
      
      analyzeToast.update('Analysis complete using local heuristic models.', 'success');
      
      // Complete Local Heuristics Fallback when server is offline
      const localEvaluation = evaluateContentLocally(text);
      renderAiDetection(localEvaluation.aiDetection);
      renderMetricsAndSentiment(localEvaluation, null);
      renderViralityDial(localEvaluation, null);
      renderRecommendations(localEvaluation, localEvaluation.aiDetection, null);
    }
  });

  // UI Loader actions
  function showLoaders() {
    const cards = document.querySelectorAll('.result-card');
    cards.forEach(card => {
      // Remove old loader if exists
      const existing = card.querySelector('.card-loader');
      if (existing) existing.remove();
      
      const loader = document.createElement('div');
      loader.className = 'card-loader';
      loader.innerHTML = '<div class="spinner"></div>';
      card.style.position = 'relative';
      card.appendChild(loader);
    });
  }

  function removeLoaders() {
    const loaders = document.querySelectorAll('.card-loader');
    loaders.forEach(loader => loader.remove());
  }

  /* ==========================================================================
     Heuristics Heuristics Analysis Engine
     ========================================================================== */
  function evaluateContentLocally(text) {
    const cleanText = text.trim();
    
    // Words and sentences count
    const words = cleanText.split(/\s+/).filter(w => w.length > 0);
    const sentences = cleanText.split(/[.!?]+/).filter(s => s.trim().length > 0);
    
    const wordCount = words.length;
    const sentenceCount = sentences.length || 1;
    
    // Syllables calculation
    let totalSyllables = 0;
    words.forEach(w => {
      totalSyllables += estimateSyllableCount(w);
    });

    // Flesch Readability calculation
    let readabilityScore = 100;
    if (wordCount > 0) {
      readabilityScore = 206.835 - 1.015 * (wordCount / sentenceCount) - 84.6 * (totalSyllables / wordCount);
    }
    
    // Limit to reasonable ranges
    readabilityScore = Math.max(0, Math.min(100, readabilityScore));

    // Hook score checks
    const firstLine = cleanText.split('\n')[0] || '';
    let hookScore = 30; // base score
    let hookReasons = [];

    if (firstLine.length > 0) {
      // Starts with number?
      if (/^\d+/.test(firstLine.trim())) {
        hookScore += 25;
        hookReasons.push('starts-with-number');
      }
      // Ends with question mark or punctuation?
      if (/[?!]$/.test(firstLine.trim())) {
        hookScore += 20;
        hookReasons.push('question-mark');
      }
      // Power words check (secret, trust, ultimate, rules, how, guide, checklist, simple, mistakes, why)
      const powerWords = /\b(secret|trust|ultimate|rules|how|guide|checklist|simple|mistakes|why|uncomfortable|revealed|exposed|viral|truth|free)\b/i;
      if (powerWords.test(firstLine)) {
        hookScore += 25;
        hookReasons.push('power-words');
      }
      // Hook length: short is better for hooks (e.g. 5 to 15 words)
      const hookWords = firstLine.split(/\s+/).filter(w => w.length > 0).length;
      if (hookWords >= 4 && hookWords <= 12) {
        hookScore += 10;
        hookReasons.push('optimal-length');
      } else if (hookWords > 20) {
        hookScore -= 10;
      }
    } else {
      hookScore = 0;
    }
    hookScore = Math.max(0, Math.min(100, hookScore));

    // Formatting checks: line breaks, character formatting density
    const lineBreaks = (cleanText.match(/\n/g) || []).length;
    let formatScore = 50; // base format
    let spacesCount = lineBreaks;
    
    // Average sentence length score
    const avgSentenceLength = wordCount / sentenceCount;
    if (avgSentenceLength >= 8 && avgSentenceLength <= 16) {
      formatScore += 15; // sweet spot
    } else if (avgSentenceLength > 25) {
      formatScore -= 15; // too wordy
    }

    // Check formatting styling: lists or short blocks
    if (lineBreaks >= 2 && wordCount / (lineBreaks + 1) < 15) {
      formatScore += 20; // nice layout (like LinkedIn spaced list)
    }

    // Emoji count check
    const emojiRegex = /[\uD800-\uDFFF\u2600-\u27BF]/g;
    const emojis = cleanText.match(emojiRegex) || [];
    const emojiCount = emojis.length;
    if (emojiCount >= 1 && emojiCount <= 3) {
      formatScore += 15;
    } else if (emojiCount > 5) {
      formatScore -= 10; // spammy
    }

    // Hashtags count check
    const hashtags = cleanText.match(/#\w+/g) || [];
    const hashtagCount = hashtags.length;
    if (hashtagCount >= 1 && hashtagCount <= 2) {
      formatScore += 10;
    } else if (hashtagCount > 4) {
      formatScore -= 15; // tag spamming
    }
    formatScore = Math.max(0, Math.min(100, formatScore));

    // Local AI Detection Heuristics
    // AI text tends to have very balanced structures, transition phrases (furthermore, in conclusion, it is important to remember),
    // repetitive starts, and lack of formatting/emojis.
    let aiProbability = 15; // standard base probability
    const transitionPhrases = /\b(furthermore|moreover|consequently|in conclusion|it is important to (note|remember)|indeed|subsequently|first and foremost|on the other hand|in order to|delve|testament)\b/i;
    if (transitionPhrases.test(cleanText)) {
      aiProbability += 30;
    }
    // High sentence length consistency (standard deviation of sentence length is low)
    if (sentenceCount >= 3) {
      const sentenceLengths = sentences.map(s => s.split(/\s+/).filter(w => w.length > 0).length);
      const avg = sentenceLengths.reduce((a,b)=>a+b, 0) / sentenceLengths.length;
      const variance = sentenceLengths.reduce((a,b)=>a + Math.pow(b - avg, 2), 0) / sentenceLengths.length;
      const stdDev = Math.sqrt(variance);
      if (stdDev < 2.5) { // very uniform sentences
        aiProbability += 20;
      }
    }
    // Lack of any emojis or hashtags
    if (emojiCount === 0 && hashtagCount === 0) {
      aiProbability += 10;
    }
    // Excess passive language ("is classified", "was performed")
    const passiveWords = /\b(is|was|were|be|been|being)\s+\w+(ed|en)\b/gi;
    const passiveCount = (cleanText.match(passiveWords) || []).length;
    if (passiveCount / sentenceCount > 1.2) {
      aiProbability += 15;
    }
    aiProbability = Math.max(5, Math.min(95, aiProbability));

    // Client-side sentiment estimation (based on positive/negative keyword lists)
    const positiveWords = /\b(great|awesome|love|amazing|best|improve|success|win|excel|happy|excited|valuable|beautiful|clean|gold|growth|benefit|profit)\b/i;
    const negativeWords = /\b(bad|hate|worst|fail|uncomfortable|exposed|critique|error|mistakes|lost|decline|pain|broke|boring|scam|terrible|hard|sad)\b/i;
    
    let posCount = (cleanText.match(positiveWords) || []).length;
    let negCount = (cleanText.match(negativeWords) || []).length;
    
    let emotionalProfile = 'Neutral';
    let localSentiment = { positive: 0.1, neutral: 0.8, negative: 0.1 };
    
    if (posCount > negCount) {
      emotionalProfile = 'Positive';
      localSentiment = { positive: 0.6, neutral: 0.35, negative: 0.05 };
    } else if (negCount > posCount) {
      emotionalProfile = 'Emotional (Controversy)';
      localSentiment = { positive: 0.05, neutral: 0.35, negative: 0.6 };
    }

    return {
      wordCount,
      sentenceCount,
      readabilityScore,
      hookScore,
      hookReasons,
      formatScore,
      emojiCount,
      hashtagCount,
      avgSentenceLength,
      aiDetection: {
        aiScore: aiProbability / 100,
        humanScore: (100 - aiProbability) / 100
      },
      sentiment: localSentiment,
      emotionalProfile
    };
  }

  // Lightweight English Syllables Counter
  function estimateSyllableCount(word) {
    word = word.toLowerCase().trim();
    if (word.length <= 3) return 1;
    // Strip silent e at the end
    word = word.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '');
    // Ignore initial y
    word = word.replace(/^y/, '');
    // Regex matches vowel groups
    const vowels = word.match(/[aeiouy]{1,2}/g);
    return vowels ? vowels.length : 1;
  }

  /* ==========================================================================
     UI Rendering functions
     ========================================================================== */
  
  // Render AI detector card
  function renderAiDetection(aiData) {
    const pctHuman = Math.round(aiData.humanScore * 100);
    const pctAi = Math.round(aiData.aiScore * 100);
    
    const fillEl = document.getElementById('ai-detector-fill');
    const txtHuman = document.getElementById('pct-human');
    const txtAi = document.getElementById('pct-ai');
    const headline = document.getElementById('ai-headline');
    const subline = document.getElementById('ai-subline');
    const icon = document.getElementById('ai-status-icon');
    const box = document.getElementById('ai-detector-box');

    // Animating widths
    fillEl.style.width = `${pctHuman}%`;
    txtHuman.textContent = `${pctHuman}% Human`;
    txtAi.textContent = `${pctAi}% AI`;

    // Visual formatting based on classification
    if (pctHuman >= 75) {
      box.className = 'detector-status-box';
      headline.textContent = 'Likely Human Written';
      subline.textContent = 'Content aligns with organic human structure and patterns.';
      icon.setAttribute('data-lucide', 'shield-check');
      icon.className = 'status-icon icon-green';
    } else if (pctHuman >= 40 && pctHuman < 75) {
      box.className = 'detector-status-box is-ai';
      headline.textContent = 'Mixed AI & Human Signals';
      subline.textContent = 'May contain minor AI edits or heavily structured sentence styling.';
      icon.setAttribute('data-lucide', 'help-circle');
      icon.className = 'status-icon icon-purple';
    } else {
      box.className = 'detector-status-box is-ai';
      headline.textContent = 'Likely AI Generated';
      subline.textContent = 'Highly repetitive patterns, uniform structures, and typical AI vocabulary detected.';
      icon.setAttribute('data-lucide', 'cpu');
      icon.className = 'status-icon icon-cyan';
    }
    lucide.createIcons();
  }

  // Render metrics progress lines
  function renderMetricsAndSentiment(localData, hfSentiment) {
    // 1. Hook Quality
    document.getElementById('metric-val-hook').textContent = `${localData.hookScore}/100`;
    document.getElementById('bar-hook').style.width = `${localData.hookScore}%`;

    // 2. Readability Description
    const score = localData.readabilityScore;
    let label = 'Easy';
    let pct = 90;
    if (score > 80) { label = 'Very Easy (Grade 5)'; pct = 95; }
    else if (score > 65) { label = 'Easy (Grade 7)'; pct = 80; }
    else if (score > 50) { label = 'Standard (Grade 9)'; pct = 60; }
    else if (score > 30) { label = 'Difficult (College)'; pct = 40; }
    else { label = 'Very Academic'; pct = 15; }

    document.getElementById('metric-val-readability').textContent = label;
    document.getElementById('bar-readability').style.width = `${pct}%`;

    // 3. Sentiment Rendering
    let sentimentLabel = localData.emotionalProfile;
    let sentimentPct = 50;

    if (hfSentiment) {
      const pos = hfSentiment.positive;
      const neg = hfSentiment.negative;
      const neu = hfSentiment.neutral;

      if (pos > neg && pos > neu) {
        sentimentLabel = 'Highly Positive';
        sentimentPct = Math.round(pos * 100);
      } else if (neg > pos && neg > neu) {
        sentimentLabel = 'Negative / Controversial';
        sentimentPct = Math.round(neg * 100);
      } else {
        sentimentLabel = 'Balanced / Neutral';
        sentimentPct = Math.round(neu * 100);
      }
    } else {
      // Local estimation fallback
      sentimentPct = localData.sentiment.positive > localData.sentiment.negative ? 75 : 45;
    }

    document.getElementById('metric-val-sentiment').textContent = sentimentLabel;
    document.getElementById('bar-sentiment').style.width = `${sentimentPct}%`;

    // 4. Density Format Score
    document.getElementById('metric-val-format').textContent = `${localData.formatScore}/100`;
    document.getElementById('bar-format').style.width = `${localData.formatScore}%`;
  }

  // Render combined virality dial gauge
  function renderViralityDial(localData, hfSentiment) {
    let baseScore = 0;
    
    // We add weights
    // - Hook: 35%
    // - Formatting Structure: 25%
    // - Readability ease: 20% (social posts do better if easy to read, score higher if easy)
    // - Emotional depth: 20%
    
    const hookVal = localData.hookScore;
    const formatVal = localData.formatScore;
    
    let readabilityVal = 50;
    if (localData.readabilityScore > 60) readabilityVal = 95; // very easy
    else if (localData.readabilityScore > 45) readabilityVal = 75; // standard
    else if (localData.readabilityScore > 20) readabilityVal = 40; // difficult
    else readabilityVal = 10; // extremely wordy

    let sentimentVal = 50;
    if (hfSentiment) {
      const maxVal = Math.max(hfSentiment.positive, hfSentiment.negative);
      sentimentVal = maxVal * 100; // Strong emotional sentiment performs better than neutral
    } else {
      sentimentVal = localData.sentiment.neutral > 0.6 ? 50 : 80;
    }

    baseScore = Math.round((hookVal * 0.35) + (formatVal * 0.25) + (readabilityVal * 0.20) + (sentimentVal * 0.20));
    baseScore = Math.max(0, Math.min(100, baseScore));

    const dialFill = document.getElementById('virality-fill');
    const dialLabel = document.getElementById('virality-label');
    const dialDesc = document.getElementById('virality-description');
    const percentageText = document.getElementById('virality-percentage');

    // SVG dashoffset calculation: r=40, circumference is 251.2
    const offset = 251.2 - (baseScore / 100) * 251.2;
    dialFill.style.strokeDashoffset = offset;
    
    percentageText.textContent = `${baseScore}%`;

    if (baseScore >= 80) {
      dialLabel.textContent = 'High Virality Potential 🔥';
      dialDesc.textContent = 'Incredible hook, structured pacing, and highly engaging emotional indicators. Great for social feeds!';
      dialFill.style.stroke = 'var(--accent-orange)';
    } else if (baseScore >= 55 && baseScore < 80) {
      dialLabel.textContent = 'Moderate Virality Potential ⚡';
      dialDesc.textContent = 'Solid readable draft. Making some structural improvements could unlock much wider reach.';
      dialFill.style.stroke = 'var(--accent-purple)';
    } else {
      dialLabel.textContent = 'Low Virality Potential ❄️';
      dialDesc.textContent = 'Too long, dense paragraphs, or a weak hook. Follow recommendations below to optimize.';
      dialFill.style.stroke = 'var(--text-muted)';
    }
  }

  // Render Actionable recommendations
  function renderRecommendations(localData, aiData, hfSentiment) {
    const list = document.getElementById('suggestions-list');
    const badge = document.getElementById('recs-count');
    
    // Clear list
    list.innerHTML = '';
    const recs = [];

    // AI Generated Text warning
    if (aiData.aiScore > 0.6) {
      recs.push({
        type: 'danger',
        text: '<strong>Reduce AI Signatures:</strong> Vary sentence lengths and insert personal perspectives or conversational transitions. Natural writing scoring improves reach.'
      });
    }

    // Hook Check
    if (localData.hookScore < 60) {
      recs.push({
        type: 'warning',
        text: '<strong>Write a Stronger Opening:</strong> Start with an engaging number, a polarizing question, or a bold assertion to secure readers in the first 2 seconds.'
      });
    }

    // Readability Check
    if (localData.readabilityScore < 45) {
      recs.push({
        type: 'warning',
        text: '<strong>Simplify Your Sentences:</strong> Average sentence length is too long. Replace complex vocabulary and break long statements into smaller fragments.'
      });
    }

    // Formatting Pacing
    if (localData.formatScore < 60 && localData.sentenceCount > 2) {
      recs.push({
        type: 'info',
        text: '<strong>Add Line Breaks:</strong> Dense paragraph walls are hard to read. Insert space between sentences to create scannable whitespace.'
      });
    }

    // Emoji density
    if (localData.emojiCount === 0) {
      recs.push({
        type: 'info',
        text: '<strong>Inject Visual Elements:</strong> Add 1-2 relevant emojis to highlight focal points and bring human warmth.'
      });
    } else if (localData.emojiCount > 5) {
      recs.push({
        type: 'warning',
        text: '<strong>Reduce Emojis:</strong> Too many icons reduce text readability and trigger spam filtering algorithms.'
      });
    }

    // Hashtags density
    if (localData.hashtagCount > 3) {
      recs.push({
        type: 'warning',
        text: '<strong>Reduce Hashtags:</strong> Limit tags to 1-2. Over-tagging lowers authentic engagement rates.'
      });
    }

    // Sentiment checks
    if (hfSentiment && hfSentiment.neutral > 0.75) {
      recs.push({
        type: 'info',
        text: '<strong>Boost Emotional Resonance:</strong> Tone is highly neutral. Incorporate action verbs or value statements to prompt emotional reactions.'
      });
    }

    // Fill empty state
    if (recs.length === 0) {
      const item = document.createElement('li');
      item.className = 'empty-state-text';
      item.innerHTML = 'All optimization benchmarks met! Your content is optimized for viral delivery.';
      list.appendChild(item);
      badge.textContent = '0 items';
      badge.className = 'recommendation-badge';
    } else {
      badge.textContent = `${recs.length} items`;
      badge.className = `recommendation-badge ${recs.length > 3 ? 'bg-orange' : ''}`;
      
      recs.forEach(rec => {
        const item = document.createElement('li');
        
        let iconName = 'check-circle';
        if (rec.type === 'danger') {
          item.className = 'suggestion-danger';
          iconName = 'alert-triangle';
        } else if (rec.type === 'warning') {
          item.className = 'suggestion-warning';
          iconName = 'info';
        } else {
          item.className = 'suggestion-info';
          iconName = 'arrow-right-circle';
        }

        item.innerHTML = `<i data-lucide="${iconName}"></i> <div>${rec.text}</div>`;
        list.appendChild(item);
      });
    }
    
    lucide.createIcons();
  }


  /* ==========================================================================
     X Feed Insights Module
     ========================================================================== */
  btnFetchFeed.addEventListener('click', async () => {
    const username = xUsernameInput.value.trim().replace('@', '');
    if (!username) {
      showToast('Please enter an X username.', 'error');
      return;
    }

    const feedToast = showToast(`Searching X user @${username}...`, 'loading', 0);

    // Hide previous review card if open
    const reviewCard = document.getElementById('account-review-card');
    if (reviewCard) reviewCard.classList.add('hidden');

    // Show loading spinners in feed panels
    accountSummary.classList.add('hidden');
    tweetsContainer.classList.add('hidden');

    const feedLoader = document.createElement('div');
    feedLoader.id = 'feed-section-loader';
    feedLoader.className = 'flex-center flex-column mt-20';
    feedLoader.innerHTML = '<div class="spinner"></div><p class="mt-10 text-muted">Retrieving timeline insights...</p>';
    btnFetchFeed.closest('.card').appendChild(feedLoader);

    try {
      const headers = {
        'x-bearer-token': sessionKeys.xBearerToken
      };

      const response = await fetch(`/api/x/tweets?username=${username}`, { headers });
      const data = await response.json();
      
      feedLoader.remove();

      if (data.error) {
        feedToast.update(`Failed to retrieve feed: ${data.error}`, 'error');
        return;
      }

      feedToast.update(`Successfully loaded insights for @${username}!`, 'success');

      // Update Simulated Mode note visually
      if (data.source === 'mock' || data.source === 'mock-fallback') {
        feedApiNotice.style.display = 'flex';
        feedApiNotice.querySelector('span').innerHTML = `Currently in <strong>Simulated Mode</strong>. Connect keys in Settings to pull live X server data.`;
      } else {
        feedApiNotice.style.display = 'none';
      }

      // Render feed components
      renderFeedResults(data, username);

    } catch (error) {
      feedLoader.remove();
      feedToast.update(`Network error fetching feed: ${error.message}`, 'error');
    }
  });

  function renderFeedResults(data, searchedUsername) {
    const tweets = data.tweets || [];
    currentTweetsData = tweets;
    
    const displayName = data.name || data.username || searchedUsername || 'X User';
    const handle = data.username || searchedUsername || 'user';
    
    // Set account summary headers
    document.getElementById('user-display-name').textContent = displayName;
    document.getElementById('user-handle').textContent = `@${handle}`;
    document.getElementById('user-avatar-initials').textContent = displayName.substring(0, 2).toUpperCase();

    const avatarImg = document.getElementById('user-avatar-image');
    const avatarInitials = document.getElementById('user-avatar-initials');
    if (data.profileImageUrl) {
      avatarImg.src = data.profileImageUrl;
      avatarImg.classList.remove('hidden');
      avatarImg.style.display = 'block';
      avatarInitials.style.display = 'none';
    } else {
      avatarImg.classList.add('hidden');
      avatarImg.style.display = 'none';
      avatarInitials.style.display = 'flex';
    }

    if (tweets.length === 0) {
      document.getElementById('stat-avg-likes').textContent = '0';
      document.getElementById('stat-avg-rt').textContent = '0';
      document.getElementById('stat-viral-rate').textContent = '0%';
      tweetsList.innerHTML = '<div class="card p-24 text-center text-muted">This account has no recent tweets.</div>';
      
      accountSummary.classList.remove('hidden');
      tweetsContainer.classList.remove('hidden');
      return;
    }

    // Calculations
    let totalLikes = 0;
    let totalRt = 0;
    tweets.forEach(t => {
      totalLikes += t.likes;
      totalRt += t.retweets;
    });

    const avgLikes = Math.round(totalLikes / tweets.length);
    const avgRt = Math.round(totalRt / tweets.length);
    
    // Determine virality threshold (e.g. any tweet beating the average likes by 1.5x)
    let viralTweetsCount = 0;
    const threshold = avgLikes * 1.5;

    // Populating Feed lists
    tweetsList.innerHTML = '';
    
    tweets.forEach(t => {
      let viralStatus = 'standard';
      let statusLabel = 'Standard Reach';
      
      if (t.likes > threshold && t.likes > 20) {
        viralStatus = 'high';
        statusLabel = 'Viral Hit 🔥';
        viralTweetsCount++;
      } else if (t.likes > avgLikes) {
        viralStatus = 'medium';
        statusLabel = 'Above Average ⚡';
      }

      const formattedDate = new Date(t.createdAt).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });

      const pfpUrl = data.profileImageUrl || `https://unavatar.io/twitter/${handle}`;
      const tweetUrl = t.id.startsWith('mock_') ? `https://x.com/${handle}` : `https://x.com/${handle}/status/${t.id}`;
      const tweetCard = document.createElement('div');
      tweetCard.className = 'tweet-card';
      tweetCard.innerHTML = `
        <div class="tweet-card-top">
          <div class="tweet-user-info">
            <div class="tweet-avatar-wrapper">
              <img class="tweet-avatar-img" src="${pfpUrl}" alt="${displayName}" onerror="this.src='https://abs.twimg.com/sticky/default_profile_images/default_profile_normal.png';">
            </div>
            <div class="tweet-user-meta">
              <span class="tweet-user-name">${displayName}</span>
              <span class="tweet-user-handle">@${handle}</span>
            </div>
          </div>
          <div class="tweet-card-top-right">
            <span class="viral-badge ${viralStatus}">${statusLabel}</span>
            <a href="${tweetUrl}" target="_blank" class="btn-tweet-link" title="View tweet on X">
              <i data-lucide="twitter"></i>
              <span>View</span>
            </a>
          </div>
        </div>
        <p class="tweet-text">${escapeHtml(t.text)}</p>
        <div class="tweet-card-footer">
          <span class="tweet-date">${formattedDate}</span>
          <span class="tweet-action-note">Original tweet insights fetched from X</span>
        </div>
        <div class="tweet-metrics">
          <div class="tweet-metric" title="Likes">
            <i data-lucide="heart" class="icon-orange"></i>
            <span>${formatMetric(t.likes)}</span>
          </div>
          <div class="tweet-metric" title="Retweets">
            <i data-lucide="repeat" class="icon-purple"></i>
            <span>${formatMetric(t.retweets)}</span>
          </div>
          <div class="tweet-metric" title="Replies">
            <i data-lucide="message-square" class="icon-cyan"></i>
            <span>${formatMetric(t.replies)}</span>
          </div>
          ${t.impressions ? `
          <div class="tweet-metric" title="Impressions">
            <i data-lucide="bar-chart-2" class="icon-green"></i>
            <span>${formatMetric(t.impressions)}</span>
          </div>
          ` : ''}
        </div>
      `;
      tweetsList.appendChild(tweetCard);
    });

    const viralityRate = Math.round((viralTweetsCount / tweets.length) * 100);

    // Set animated counter statistics
    document.getElementById('stat-avg-likes').textContent = formatMetric(avgLikes);
    document.getElementById('stat-avg-rt').textContent = formatMetric(avgRt);
    document.getElementById('stat-viral-rate').textContent = `${viralityRate}%`;

    // Reveal panels
    accountSummary.classList.remove('hidden');
    tweetsContainer.classList.remove('hidden');
    
    lucide.createIcons();
  }

  // Basic utility formatters
  function escapeHtml(unsafe) {
    return unsafe
         .replace(/&/g, "&amp;")
         .replace(/</g, "&lt;")
         .replace(/>/g, "&gt;")
         .replace(/"/g, "&quot;")
         .replace(/'/g, "&#039;");
  }

  function formatMetric(num) {
    if (num >= 1000000) {
      return (num / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    }
    if (num >= 1000) {
      return (num / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
    }
    return num;
  }

  // Account Review Module
  const btnReview = document.getElementById('btn-review-account');
  const reviewCard = document.getElementById('account-review-card');
  const btnCloseReview = document.getElementById('btn-close-review');

  if (btnReview) {
    btnReview.addEventListener('click', () => {
      const originalHtml = btnReview.innerHTML;
      btnReview.disabled = true;
      btnReview.innerHTML = `<div class="spinner" style="width: 14px; height: 14px; border-width: 2px; border-top-color: var(--accent-purple); animation: spin 1s infinite linear;"></div> <span style="margin-left: 6px;">Analyzing Profile...</span>`;
      
      const username = xUsernameInput.value.trim().replace('@', '') || 'user';

      setTimeout(async () => {
        try {
          const response = await fetch('/api/x/review', {
            method: 'POST',
            headers: { 
              'Content-Type': 'application/json',
              'x-hf-token': sessionKeys.hfToken
            },
            body: JSON.stringify({ tweets: currentTweetsData, username })
          });
          const data = await response.json();

          if (data.error) {
            showToast(`Analysis failed: ${data.error}`, 'error');
            return;
          }

          document.getElementById('review-niche-text').innerHTML = data.nicheHtml;
          document.getElementById('review-viral-text').innerHTML = data.viralHtml;

          reviewCard.classList.remove('hidden');
          reviewCard.scrollIntoView({ behavior: 'smooth' });

          const title = reviewCard.querySelector('.card-header h3');
          if (data.source === 'huggingface') {
            title.innerHTML = 'AI Account Review & Strategy <span style="font-size: 11px; color: var(--accent-green); background: rgba(16, 185, 129, 0.15); padding: 2px 8px; border-radius: 10px; margin-left: 10px; font-weight: 500;">HF AI Active</span>';
          } else {
            title.innerHTML = 'AI Account Review & Strategy <span style="font-size: 11px; color: var(--accent-yellow); background: rgba(234, 179, 8, 0.15); padding: 2px 8px; border-radius: 10px; margin-left: 10px; font-weight: 500;">Heuristic Mode</span>';
          }
        } catch (error) {
          console.error('Account review API failed:', error);
          showToast('Could not analyze account strategy.', 'error');
        } finally {
          btnReview.disabled = false;
          btnReview.innerHTML = originalHtml;
          lucide.createIcons();
        }
      }, 300);
    });
  }

  if (btnCloseReview) {
    btnCloseReview.addEventListener('click', () => {
      reviewCard.classList.add('hidden');
    });
  }
});
