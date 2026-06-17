/**
 * BigQuery Release Explorer & Share
 * Client-side App Logic
 */

document.addEventListener('DOMContentLoaded', () => {
    // App State
    const state = {
        updates: [],
        filteredUpdates: [],
        selectedUpdate: null,
        activeCategory: 'all',
        searchQuery: '',
        sortBy: 'newest',
        isLoading: false
    };

    // DOM Elements
    const refreshBtn = document.getElementById('refresh-button');
    const spinnerIcon = document.getElementById('spinner-icon');
    const syncStatusText = document.getElementById('sync-status-text');
    
    const searchInput = document.getElementById('search-input');
    const clearSearchBtn = document.getElementById('clear-search');
    const categoryFilters = document.getElementById('category-filters');
    const sortSelect = document.getElementById('sort-select');
    
    const resultsCount = document.getElementById('results-count');
    const activeFiltersDesc = document.getElementById('active-filters-desc');
    const cardsList = document.getElementById('cards-list');
    
    const skeletonLoader = document.getElementById('skeleton-loader');
    const errorState = document.getElementById('error-state');
    const errorMessage = document.getElementById('error-message');
    const retryBtn = document.getElementById('retry-button');
    
    const emptyState = document.getElementById('empty-state');
    const resetFiltersBtn = document.getElementById('reset-filters-btn');
    
    // Composer elements
    const composerPrompt = document.getElementById('composer-prompt');
    const composerForm = document.getElementById('composer-form');
    const composerBadge = document.getElementById('composer-badge');
    const composerDate = document.getElementById('composer-date');
    const composerPreviewContent = document.getElementById('composer-preview-content');
    const composerOriginalLink = document.getElementById('composer-original-link');
    
    const tweetTextarea = document.getElementById('tweet-textarea');
    const resetTweetBtn = document.getElementById('reset-tweet-btn');
    const characterCounter = document.getElementById('character-counter');
    const limitWarning = document.getElementById('limit-warning');
    const copyTweetBtn = document.getElementById('copy-tweet-btn');
    const shareTweetBtn = document.getElementById('share-tweet-btn');
    const closeComposerBtn = document.getElementById('close-composer-btn');
    
    // Toast
    const toast = document.getElementById('toast-notification');
    const toastMsg = document.getElementById('toast-message');

    // ==========================================================================
    // Fetch Data from API
    // ==========================================================================
    async function fetchReleases(forceRefresh = false) {
        if (state.isLoading) return;
        
        setLoadingState(true);
        try {
            const url = `/api/releases${forceRefresh ? '?refresh=true' : ''}`;
            const response = await fetch(url);
            
            if (!response.ok) {
                throw new Error(`Server returned status ${response.status}`);
            }
            
            const data = await response.json();
            
            if (data.status === 'error') {
                throw new Error(data.message);
            }
            
            state.updates = data.updates || [];
            
            // Format last fetched time
            updateSyncStatus(data.last_fetched, data.source);
            
            // Apply filtering and display
            filterAndRenderUpdates();
            
            // Re-select previously selected item if it still exists
            if (state.selectedUpdate) {
                const found = state.updates.find(u => u.id === state.selectedUpdate.id);
                if (found) {
                    selectUpdate(found);
                } else {
                    deselectUpdate();
                }
            }
        } catch (error) {
            console.error('Fetch error:', error);
            showError(error.message || 'Failed to fetch release notes from the server.');
        } finally {
            setLoadingState(false);
        }
    }

    // ==========================================================================
    // Loading, Error and Sync Status Handlers
    // ==========================================================================
    function setLoadingState(loading) {
        state.isLoading = loading;
        if (loading) {
            spinnerIcon.classList.add('spinning');
            refreshBtn.disabled = true;
            skeletonLoader.classList.remove('hidden');
            cardsList.classList.add('hidden');
            errorState.classList.add('hidden');
            emptyState.classList.add('hidden');
        } else {
            spinnerIcon.classList.remove('spinning');
            refreshBtn.disabled = false;
            skeletonLoader.classList.add('hidden');
            cardsList.classList.remove('hidden');
        }
    }

    function showError(msg) {
        errorMessage.textContent = msg;
        errorState.classList.remove('hidden');
        cardsList.classList.add('hidden');
        skeletonLoader.classList.add('hidden');
        emptyState.classList.add('hidden');
        syncStatusText.textContent = 'Sync failed';
    }

    function updateSyncStatus(timestamp, source) {
        const date = new Date(timestamp * 1000);
        const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        const sourceLabel = source === 'cache' ? 'cached' : source === 'cache_fallback' ? 'cached (fallback)' : 'live';
        syncStatusText.textContent = `Synced: ${timeStr} (${sourceLabel})`;
    }

    // ==========================================================================
    // Filtering, Sorting and Rendering
    // ==========================================================================
    function filterAndRenderUpdates() {
        // 1. Filter by category
        let result = state.updates;
        if (state.activeCategory !== 'all') {
            result = result.filter(u => u.type.toLowerCase() === state.activeCategory.toLowerCase());
        }
        
        // 2. Filter by search query
        if (state.searchQuery.trim() !== '') {
            const query = state.searchQuery.toLowerCase().trim();
            result = result.filter(u => 
                u.text_content.toLowerCase().includes(query) || 
                u.type.toLowerCase().includes(query) || 
                u.date.toLowerCase().includes(query)
            );
        }
        
        // 3. Sort updates
        result.sort((a, b) => {
            // GCP updates feed uses format like "June 16, 2026", which parsers can easily parse
            const dateA = new Date(a.date);
            const dateB = new Date(b.date);
            
            if (state.sortBy === 'newest') {
                return dateB - dateA;
            } else {
                return dateA - dateB;
            }
        });
        
        state.filteredUpdates = result;
        renderCards();
    }

    function renderCards() {
        cardsList.innerHTML = '';
        
        // Update results metadata
        resultsCount.textContent = `Showing ${state.filteredUpdates.length} updates`;
        
        let desc = '';
        if (state.activeCategory !== 'all') {
            desc += `Type: ${state.activeCategory} `;
        }
        if (state.searchQuery.trim() !== '') {
            desc += `Matching "${state.searchQuery}"`;
        }
        activeFiltersDesc.textContent = desc;

        if (state.filteredUpdates.length === 0) {
            emptyState.classList.remove('hidden');
            return;
        }
        
        emptyState.classList.add('hidden');

        state.filteredUpdates.forEach(update => {
            const card = document.createElement('div');
            
            // Establish card categories for left border colors
            const typeClass = update.type.toLowerCase();
            let borderClass = 'default-card';
            if (typeClass.includes('feature')) borderClass = 'feature-card';
            else if (typeClass.includes('announcement')) borderClass = 'announcement-card';
            else if (typeClass.includes('issue')) borderClass = 'issue-card';
            else if (typeClass.includes('change')) borderClass = 'change-card';
            else if (typeClass.includes('deprecation')) borderClass = 'deprecation-card';

            card.className = `release-card ${borderClass}`;
            if (state.selectedUpdate && state.selectedUpdate.id === update.id) {
                card.classList.add('selected');
            }
            
            // Build badge class
            let badgeClass = 'default';
            if (typeClass.includes('feature')) badgeClass = 'feature';
            else if (typeClass.includes('announcement')) badgeClass = 'announcement';
            else if (typeClass.includes('issue')) badgeClass = 'issue';
            else if (typeClass.includes('change')) badgeClass = 'change';
            else if (typeClass.includes('deprecation')) badgeClass = 'deprecation';

            card.innerHTML = `
                <div class="card-header">
                    <span class="badge ${badgeClass}">${update.type}</span>
                    <span class="card-date">${update.date}</span>
                </div>
                <div class="card-body">
                    ${update.html_content}
                </div>
                <div class="card-footer">
                    <div class="card-actions">
                        <button class="card-action-btn tweet-btn-hover" aria-label="Select to share update">
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                            </svg>
                            <span>Share</span>
                        </button>
                    </div>
                </div>
            `;
            
            // Select card on click
            card.addEventListener('click', (e) => {
                // If user clicks a link inside the card, don't trigger selection (though links are styled pointer-events none, just in case)
                if (e.target.tagName === 'A') return;
                
                selectUpdate(update);
                
                // Scroll composer into view on mobile
                if (window.innerWidth <= 900) {
                    composerForm.scrollIntoView({ behavior: 'smooth' });
                }
            });
            
            cardsList.appendChild(card);
        });
    }

    // ==========================================================================
    // Selection & Tweet Composer Logic
    // ==========================================================================
    function selectUpdate(update) {
        state.selectedUpdate = update;
        
        // Update selected class in DOM
        const cards = cardsList.querySelectorAll('.release-card');
        const updatesList = state.filteredUpdates;
        cards.forEach((card, idx) => {
            const cardUpdate = updatesList[idx];
            if (cardUpdate && cardUpdate.id === update.id) {
                card.classList.add('selected');
            } else {
                card.classList.remove('selected');
            }
        });
        
        // Update composer panel contents
        composerPrompt.classList.add('hidden');
        composerForm.classList.remove('hidden');
        
        // Badge type
        const typeClass = update.type.toLowerCase();
        let badgeClass = 'default';
        if (typeClass.includes('feature')) badgeClass = 'feature';
        else if (typeClass.includes('announcement')) badgeClass = 'announcement';
        else if (typeClass.includes('issue')) badgeClass = 'issue';
        else if (typeClass.includes('change')) badgeClass = 'change';
        else if (typeClass.includes('deprecation')) badgeClass = 'deprecation';
        
        composerBadge.className = `badge ${badgeClass}`;
        composerBadge.textContent = update.type;
        composerDate.textContent = update.date;
        
        // Inject update content HTML preview
        composerPreviewContent.innerHTML = update.html_content;
        composerOriginalLink.href = update.link;
        
        // Draft default tweet
        resetTweetDraft();
    }

    function deselectUpdate() {
        state.selectedUpdate = null;
        composerForm.classList.add('hidden');
        composerPrompt.classList.remove('hidden');
        
        // Remove selected class from cards
        const cards = cardsList.querySelectorAll('.release-card');
        cards.forEach(card => card.classList.remove('selected'));
    }

    function generateDefaultTweetText(update) {
        // Clean double quotes, excess whitespaces, etc.
        let text = update.text_content || '';
        
        // Max characters for description to fit standard 280-char tweet limits comfortably
        // Format: "BigQuery [Date] Update:\n[Type] - [Text]\n\nLink\n#BigQuery"
        // Title elements occupy roughly 100 characters.
        const metaLength = `BigQuery [${update.date}] Update:\n[${update.type}] \n\nMore: ${update.link}\n#BigQuery #GoogleCloud`.length;
        const availableSpace = 280 - metaLength;
        
        if (text.length > availableSpace) {
            text = text.substring(0, availableSpace - 4) + '...';
        }
        
        return `BigQuery [${update.date}] Update:\n[${update.type}] ${text}\n\nMore: ${update.link}\n#BigQuery #GoogleCloud`;
    }

    function resetTweetDraft() {
        if (!state.selectedUpdate) return;
        const text = generateDefaultTweetText(state.selectedUpdate);
        tweetTextarea.value = text;
        updateCharCount();
    }

    function updateCharCount() {
        const count = tweetTextarea.value.length;
        characterCounter.textContent = `${count} / 280`;
        
        if (count > 280) {
            characterCounter.classList.add('warning');
            limitWarning.classList.remove('hidden');
        } else {
            characterCounter.classList.remove('warning');
            limitWarning.classList.add('hidden');
        }
    }

    function showToast(message, type = 'success') {
        toastMsg.textContent = message;
        
        if (type === 'error') {
            toast.style.backgroundColor = '#ef4444';
        } else {
            toast.style.backgroundColor = 'rgba(16, 185, 129, 0.95)';
        }
        
        toast.classList.remove('hidden');
        setTimeout(() => {
            toast.classList.add('hidden');
        }, 3000);
    }

    // ==========================================================================
    // Event Listeners
    // ==========================================================================
    
    // Refresh feed button
    refreshBtn.addEventListener('click', () => {
        fetchReleases(true);
    });

    // Search input interactions
    searchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        if (state.searchQuery.trim() !== '') {
            clearSearchBtn.classList.remove('hidden');
        } else {
            clearSearchBtn.classList.add('hidden');
        }
        filterAndRenderUpdates();
    });

    // Clear search
    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        state.searchQuery = '';
        clearSearchBtn.classList.add('hidden');
        filterAndRenderUpdates();
        searchInput.focus();
    });

    // Category pills click handler
    categoryFilters.addEventListener('click', (e) => {
        const pill = e.target.closest('.pill');
        if (!pill) return;
        
        // Remove active class from all pills
        const pills = categoryFilters.querySelectorAll('.pill');
        pills.forEach(p => p.classList.remove('active'));
        
        // Activate selected pill
        pill.classList.add('active');
        state.activeCategory = pill.dataset.type;
        
        filterAndRenderUpdates();
    });

    // Sort select
    sortSelect.addEventListener('change', (e) => {
        state.sortBy = e.target.value;
        filterAndRenderUpdates();
    });

    // Composer close / deselect
    closeComposerBtn.addEventListener('click', deselectUpdate);

    // Composer reset tweet template
    resetTweetBtn.addEventListener('click', resetTweetDraft);

    // Tweet text editor character tracking
    tweetTextarea.addEventListener('input', updateCharCount);

    // Copy to clipboard Action
    copyTweetBtn.addEventListener('click', async () => {
        const text = tweetTextarea.value;
        if (!text) return;
        
        try {
            await navigator.clipboard.writeText(text);
            showToast('Tweet draft copied to clipboard!');
        } catch (err) {
            console.error('Failed to copy text: ', err);
            // Fallback for copy
            tweetTextarea.select();
            document.execCommand('copy');
            showToast('Tweet draft copied to clipboard!');
        }
    });

    // Share Tweet Action
    shareTweetBtn.addEventListener('click', () => {
        const text = tweetTextarea.value;
        if (!text) return;
        
        const intentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(intentUrl, '_blank', 'noopener,noreferrer,width=550,height=420');
    });

    // Reset filters button (from Empty State)
    resetFiltersBtn.addEventListener('click', () => {
        // Reset Search
        searchInput.value = '';
        state.searchQuery = '';
        clearSearchBtn.classList.add('hidden');
        
        // Reset Pills
        const pills = categoryFilters.querySelectorAll('.pill');
        pills.forEach(p => p.classList.remove('active'));
        categoryFilters.querySelector('[data-type="all"]').classList.add('active');
        state.activeCategory = 'all';
        
        // Reset Sort
        sortSelect.value = 'newest';
        state.sortBy = 'newest';
        
        filterAndRenderUpdates();
    });

    // Retry fetching (from Error State)
    retryBtn.addEventListener('click', () => {
        fetchReleases(true);
    });

    // Initialize - Fetch cached or live release notes on load
    fetchReleases(false);
});
