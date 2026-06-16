/**
 * BigQuery Release Pulse - Core Javascript Application
 */

document.addEventListener('DOMContentLoaded', () => {
    // App State
    const state = {
        items: [],
        lastUpdated: null,
        activeCategory: 'all',
        searchQuery: '',
        sortBy: 'newest',
        selectedItem: null
    };

    // DOM Elements
    const elements = {
        btnRefresh: document.getElementById('btn-refresh'),
        lastUpdatedText: document.getElementById('last-updated-text'),
        searchInput: document.getElementById('search-input'),
        btnClearSearch: document.getElementById('btn-clear-search'),
        categoryFilters: document.getElementById('category-filters'),
        sortSelect: document.getElementById('sort-select'),
        grid: document.getElementById('release-notes-grid'),
        loadingContainer: document.getElementById('loading-container'),
        errorContainer: document.getElementById('error-container'),
        errorMessage: document.getElementById('error-message'),
        emptyContainer: document.getElementById('empty-container'),
        btnRetry: document.getElementById('btn-retry'),
        btnResetFilters: document.getElementById('btn-reset-filters'),
        
        // Modal elements
        tweetModal: document.getElementById('tweet-modal'),
        tweetTextarea: document.getElementById('tweet-textarea'),
        tweetPreviewTitle: document.getElementById('tweet-preview-title'),
        tweetPreviewDesc: document.getElementById('tweet-preview-desc'),
        charCount: document.getElementById('char-count'),
        charProgressCircle: document.getElementById('char-progress-circle'),
        tweetWarning: document.getElementById('tweet-warning'),
        btnCloseModal: document.getElementById('btn-close-modal'),
        btnCancelTweet: document.getElementById('btn-cancel-tweet'),
        btnSendTweet: document.getElementById('btn-send-tweet'),
        
        // Count Badges
        badgeAll: document.getElementById('badge-all'),
        badgeFeature: document.getElementById('badge-feature'),
        badgeIssue: document.getElementById('badge-issue'),
        badgeDeprecation: document.getElementById('badge-deprecation'),
        badgeOther: document.getElementById('badge-other'),
        toastContainer: document.getElementById('toast-container')
    };

    // Initialize the App
    init();

    function init() {
        // Fetch initial release notes
        loadReleases(false);

        // Bind event listeners
        elements.btnRefresh.addEventListener('click', () => loadReleases(true));
        elements.btnRetry.addEventListener('click', () => loadReleases(true));
        
        elements.searchInput.addEventListener('input', handleSearch);
        elements.btnClearSearch.addEventListener('click', clearSearch);
        
        elements.categoryFilters.addEventListener('click', handleCategoryFilter);
        elements.sortSelect.addEventListener('change', handleSort);
        elements.btnResetFilters.addEventListener('click', resetAllFilters);
        
        // Modal Events
        elements.btnCloseModal.addEventListener('click', hideModal);
        elements.btnCancelTweet.addEventListener('click', hideModal);
        elements.btnSendTweet.addEventListener('click', postTweet);
        elements.tweetTextarea.addEventListener('input', updateCharCounter);
        
        // Close modal when clicking outside the card
        elements.tweetModal.addEventListener('click', (e) => {
            if (e.target === elements.tweetModal) {
                hideModal();
            }
        });
        
        // Handle Escape key to close modal
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && elements.tweetModal.style.display !== 'none') {
                hideModal();
            }
        });
    }

    /* ==========================================================================
       API / Fetching Logic
       ========================================================================== */
    
    async function loadReleases(isRefresh = false) {
        setLoadingState(true, isRefresh);
        
        const endpoint = isRefresh ? '/api/refresh' : '/api/releases';
        const method = isRefresh ? 'POST' : 'GET';
        
        try {
            const response = await fetch(endpoint, { method });
            if (!response.ok) {
                throw new Error(`Server returned status code ${response.status}`);
            }
            
            const data = await response.json();
            
            if (data.error) {
                throw new Error(data.error);
            }
            
            state.items = data.items || [];
            state.lastUpdated = data.last_updated;
            
            // Render updates
            renderApp();
            
            if (isRefresh) {
                showToast('Release notes successfully updated!', 'success');
            }
        } catch (error) {
            console.error('Error loading release notes:', error);
            showErrorState(error.message);
            showToast('Failed to fetch updates.', 'error');
        } finally {
            setLoadingState(false, isRefresh);
        }
    }

    function setLoadingState(isLoading, isRefreshButton = false) {
        if (isLoading) {
            elements.errorContainer.style.display = 'none';
            elements.emptyContainer.style.display = 'none';
            
            if (isRefreshButton) {
                elements.btnRefresh.classList.add('spinning');
                elements.btnRefresh.disabled = true;
                const statusIndicator = document.querySelector('.status-indicator');
                if (statusIndicator) statusIndicator.classList.add('loading');
                elements.lastUpdatedText.textContent = 'Updating feed...';
            } else {
                elements.grid.style.display = 'none';
                elements.loadingContainer.style.display = 'flex';
            }
        } else {
            elements.btnRefresh.classList.remove('spinning');
            elements.btnRefresh.disabled = false;
            const statusIndicator = document.querySelector('.status-indicator');
            if (statusIndicator) statusIndicator.classList.remove('loading');
            
            if (state.lastUpdated) {
                elements.lastUpdatedText.textContent = `Synced: ${state.lastUpdated}`;
            } else {
                elements.lastUpdatedText.textContent = 'Not synced';
            }
            
            elements.loadingContainer.style.display = 'none';
        }
    }

    function showErrorState(message) {
        elements.loadingContainer.style.display = 'none';
        elements.grid.style.display = 'none';
        elements.errorMessage.textContent = message || 'An error occurred while parsing the BigQuery release feed.';
        elements.errorContainer.style.display = 'flex';
    }

    /* ==========================================================================
       Render UI Logic
       ========================================================================== */

    function renderApp() {
        // Filter and sort items
        const filteredItems = getFilteredAndSortedItems();
        
        // Update Filter Badges/Counters
        updateFilterBadges();
        
        // Show empty state if no items
        if (filteredItems.length === 0) {
            elements.grid.style.display = 'none';
            elements.emptyContainer.style.display = 'flex';
            return;
        }
        
        elements.emptyContainer.style.display = 'none';
        elements.grid.style.display = 'grid';
        
        // Clear grid
        elements.grid.innerHTML = '';
        
        // Build cards
        filteredItems.forEach(item => {
            const card = createCardElement(item);
            elements.grid.appendChild(card);
        });
    }

    function getFilteredAndSortedItems() {
        // Filter by category
        let result = state.items.filter(item => {
            if (state.activeCategory === 'all') return true;
            if (state.activeCategory === 'Other') {
                return !['Feature', 'Issue', 'Deprecation'].includes(item.type);
            }
            return item.type.toLowerCase() === state.activeCategory.toLowerCase();
        });
        
        // Filter by search query
        if (state.searchQuery.trim() !== '') {
            const query = state.searchQuery.toLowerCase();
            result = result.filter(item => {
                return (
                    item.text.toLowerCase().includes(query) ||
                    item.type.toLowerCase().includes(query) ||
                    item.date.toLowerCase().includes(query) ||
                    item.html.toLowerCase().includes(query)
                );
            });
        }
        
        // Sort items
        result.sort((a, b) => {
            // Note: Date formats are e.g. "June 15, 2026". We can parse them or use index order.
            // Since the API parses them in order from the feed (newest first), we can use the ID or 
            // construct Date objects. Let's parse them to Date objects for safety.
            const dateA = new Date(a.date);
            const dateB = new Date(b.date);
            
            if (state.sortBy === 'newest') {
                return dateB - dateA;
            } else {
                return dateA - dateB;
            }
        });
        
        return result;
    }

    function updateFilterBadges() {
        // Compute count for each category
        let countAll = 0;
        let countFeature = 0;
        let countIssue = 0;
        let countDeprecation = 0;
        let countOther = 0;
        
        const query = state.searchQuery.toLowerCase().trim();
        
        state.items.forEach(item => {
            // Check if matches search query first (so badges reflect current search subset)
            const matchesSearch = query === '' || (
                item.text.toLowerCase().includes(query) ||
                item.type.toLowerCase().includes(query) ||
                item.date.toLowerCase().includes(query)
            );
            
            if (matchesSearch) {
                countAll++;
                if (item.type === 'Feature') countFeature++;
                else if (item.type === 'Issue') countIssue++;
                else if (item.type === 'Deprecation') countDeprecation++;
                else countOther++;
            }
        });
        
        elements.badgeAll.textContent = countAll;
        elements.badgeFeature.textContent = countFeature;
        elements.badgeIssue.textContent = countIssue;
        elements.badgeDeprecation.textContent = countDeprecation;
        elements.badgeOther.textContent = countOther;
    }

    function createCardElement(item) {
        const article = document.createElement('article');
        
        // Set dynamic classes based on category
        const catClass = `category-${item.type.toLowerCase()}`;
        const isValidCategory = ['feature', 'issue', 'deprecation'].includes(item.type.toLowerCase());
        article.className = `update-card ${isValidCategory ? catClass : 'category-other'}`;
        article.dataset.id = item.id;
        
        // Get badge class
        const typeClass = item.type.toLowerCase();
        const badgeClass = ['feature', 'issue', 'deprecation'].includes(typeClass) ? typeClass : 'other';
        
        article.innerHTML = `
            <div>
                <div class="card-header">
                    <span class="card-date">${item.date}</span>
                    <span class="type-pill ${badgeClass}">${item.type}</span>
                </div>
                <div class="card-body">
                    ${item.html}
                </div>
            </div>
            <div class="card-actions">
                <a href="${item.link}" target="_blank" rel="noopener noreferrer" class="action-link" title="View official release documentation">
                    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <path d="M10 6H6C4.89543 6 4 6.89543 4 8V18C4 19.1046 4.89543 20 6 20H16C17.1046 20 18 19.1046 18 18V14M14 4H20M20 4V10M20 4L12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                    <span>Docs Link</span>
                </a>
                <button class="btn-tweet-card btn-tweet-trigger" aria-label="Share update on X">
                    <svg viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                    </svg>
                    <span>Tweet</span>
                </button>
            </div>
        `;
        
        // Attach click event for Tweet trigger
        const btnTweet = article.querySelector('.btn-tweet-trigger');
        btnTweet.addEventListener('click', () => showTweetModal(item));
        
        return article;
    }

    /* ==========================================================================
       Filter & Search Event Handlers
       ========================================================================== */

    function handleSearch(e) {
        state.searchQuery = e.target.value;
        
        // Toggle Clear Button visibility
        if (state.searchQuery.trim() !== '') {
            elements.btnClearSearch.style.display = 'flex';
        } else {
            elements.btnClearSearch.style.display = 'none';
        }
        
        renderApp();
    }

    function clearSearch() {
        elements.searchInput.value = '';
        state.searchQuery = '';
        elements.btnClearSearch.style.display = 'none';
        elements.searchInput.focus();
        renderApp();
    }

    function handleCategoryFilter(e) {
        const btn = e.target.closest('.filter-btn');
        if (!btn) return;
        
        // Update active class
        const filterBtns = elements.categoryFilters.querySelectorAll('.filter-btn');
        filterBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        
        // Update category state
        state.activeCategory = btn.dataset.category;
        renderApp();
    }

    function handleSort(e) {
        state.sortBy = e.target.value;
        renderApp();
    }

    function resetAllFilters() {
        elements.searchInput.value = '';
        state.searchQuery = '';
        elements.btnClearSearch.style.display = 'none';
        
        const filterBtns = elements.categoryFilters.querySelectorAll('.filter-btn');
        filterBtns.forEach(b => b.classList.remove('active'));
        filterBtns[0].classList.add('active');
        state.activeCategory = 'all';
        
        elements.sortSelect.value = 'newest';
        state.sortBy = 'newest';
        
        renderApp();
    }

    /* ==========================================================================
       Twitter / X Modal Logic
       ========================================================================== */
    
    function showTweetModal(item) {
        state.selectedItem = item;
        
        // Setup initial text content for draft
        // Emojis based on category
        let emoji = '🚀';
        if (item.type === 'Issue') emoji = '⚠️';
        else if (item.type === 'Deprecation') emoji = '🛑';
        
        // Truncate update text if too long to leave space for tags and link
        const maxTextLen = 140;
        let summaryText = item.text;
        if (summaryText.length > maxTextLen) {
            summaryText = summaryText.substring(0, maxTextLen) + '...';
        }
        
        // Format of the tweet text
        const draftText = `${emoji} [BigQuery ${item.type}] ${item.date}:\n\n"${summaryText}"\n\nRead official docs:\n${item.link} #GoogleCloud #BigQuery`;
        
        // Pre-fill fields
        elements.tweetTextarea.value = draftText;
        
        // Set up the preview cards info
        elements.tweetPreviewTitle.textContent = `BigQuery Release Notes (${item.date})`;
        
        // Quick description snippet
        const snippetText = item.text.substring(0, 100) + (item.text.length > 100 ? '...' : '');
        elements.tweetPreviewDesc.textContent = snippetText;
        
        // Show modal
        elements.tweetModal.style.display = 'flex';
        elements.tweetTextarea.focus();
        
        // Trigger initial calculations
        updateCharCounter();
        
        // Prevent body scroll
        document.body.style.overflow = 'hidden';
    }

    function hideModal() {
        elements.tweetModal.style.display = 'none';
        state.selectedItem = null;
        
        // Restore body scroll
        document.body.style.overflow = '';
    }

    function updateCharCounter() {
        const text = elements.tweetTextarea.value;
        
        // X/Twitter URL logic: any link in tweet counts as exactly 23 characters.
        // We will find all URLs in text, subtract their characters, and add 23 per URL.
        const urlRegex = /(https?:\/\/[^\s]+)/g;
        const urls = text.match(urlRegex) || [];
        
        let characterCount = text.length;
        
        if (urls.length > 0) {
            urls.forEach(url => {
                characterCount = characterCount - url.length + 23;
            });
        }
        
        elements.charCount.textContent = `${characterCount} / 280`;
        
        // Render Progress Ring (max 280 characters)
        const radius = 10;
        const circumference = 2 * Math.PI * radius;
        const percent = Math.min((characterCount / 280) * 100, 100);
        const offset = circumference - (percent / 100) * circumference;
        
        elements.charProgressCircle.style.strokeDashoffset = offset;
        
        // Update color and warnings based on limit
        if (characterCount > 280) {
            elements.charProgressCircle.style.stroke = '#ef4444'; // Red
            elements.charCount.style.color = '#ef4444';
            elements.tweetWarning.style.display = 'block';
            elements.btnSendTweet.disabled = true;
            elements.btnSendTweet.style.opacity = '0.5';
            elements.btnSendTweet.style.cursor = 'not-allowed';
        } else {
            elements.tweetWarning.style.display = 'none';
            elements.btnSendTweet.disabled = false;
            elements.btnSendTweet.style.opacity = '1';
            elements.btnSendTweet.style.cursor = 'pointer';
            
            if (characterCount >= 260) {
                elements.charProgressCircle.style.stroke = '#f59e0b'; // Amber/Yellow
                elements.charCount.style.color = '#f59e0b';
            } else {
                elements.charProgressCircle.style.stroke = '#38bdf8'; // Cyan
                elements.charCount.style.color = 'var(--color-text-muted)';
            }
        }
    }

    function postTweet() {
        const tweetText = elements.tweetTextarea.value;
        if (!tweetText.trim()) return;
        
        // Open Twitter Web Intent
        const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
        window.open(url, '_blank', 'noopener,noreferrer,width=550,height=420');
        
        // Close modal and show success toast
        hideModal();
        showToast('Redirected to X to publish tweet!', 'success');
    }

    /* ==========================================================================
       Toast Notification Helper
       ========================================================================== */
    
    function showToast(message, type = 'success') {
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        
        // Choose suitable icon
        let iconSvg = '';
        if (type === 'success') {
            iconSvg = `
                <svg viewBox="0 0 24 24" fill="none" width="20" height="20" stroke="#10b981" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14M22 4L12 14.01l-3-3" />
                </svg>
            `;
        } else {
            iconSvg = `
                <svg viewBox="0 0 24 24" fill="none" width="20" height="20" stroke="#ef4444" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
            `;
        }
        
        toast.innerHTML = `
            <div style="display: flex; align-items: center; gap: 0.75rem;">
                ${iconSvg}
                <span class="toast-content">${message}</span>
            </div>
            <button class="toast-close" style="background:transparent; border:none; cursor:pointer; color:var(--color-text-dark);" aria-label="Close message">
                <svg viewBox="0 0 24 24" fill="none" width="16" height="16" stroke="currentColor" stroke-width="2">
                    <path d="M18 6L6 18M6 6L18 18"/>
                </svg>
            </button>
        `;
        
        elements.toastContainer.appendChild(toast);
        
        // Animate slide-in
        setTimeout(() => toast.classList.add('show'), 10);
        
        // Auto remove
        const autoRemoveTimeout = setTimeout(() => {
            removeToast(toast);
        }, 4000);
        
        // Manual close
        toast.querySelector('.toast-close').addEventListener('click', () => {
            clearTimeout(autoRemoveTimeout);
            removeToast(toast);
        });
    }

    function removeToast(toast) {
        toast.classList.remove('show');
        toast.addEventListener('transitionend', () => {
            toast.remove();
        });
    }
});
