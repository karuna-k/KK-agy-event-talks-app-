// Global State Variables
let rawEntries = []; // Loaded entries directly from API
let parsedItems = []; // Exploded entry items (each H3 block inside entries)
let selectedItemIds = new Set(); // Set of currently selected update IDs
let activeTypeFilter = 'all'; // Current type filter

// DOM Elements
const loader = document.getElementById('loader');
const emptyState = document.getElementById('emptyState');
const timeline = document.getElementById('feedTimeline');
const searchInput = document.getElementById('searchInput');
const typeFilters = document.getElementById('typeFilters');
const refreshBtn = document.getElementById('refreshBtn');
const refreshIcon = document.getElementById('refreshIcon');
const syncStatusBadge = document.getElementById('syncStatus');
const statusIndicator = document.getElementById('statusIndicator');

// Selection Bar Elements
const multiSelectCard = document.getElementById('multiSelectCard');
const selectedCountText = document.getElementById('selectedCount');
const tweetSelectedBtn = document.getElementById('tweetSelectedBtn');
const clearSelectionBtn = document.getElementById('clearSelectionBtn');

// Modal Elements
const tweetModal = document.getElementById('tweetModal');
const tweetTextarea = document.getElementById('tweetTextarea');
const tweetPreview = document.getElementById('tweetPreview');
const charCount = document.getElementById('charCount');
const publishTweetBtn = document.getElementById('publishTweetBtn');
const closeModalBtn = document.getElementById('closeModalBtn');
const cancelTweetBtn = document.getElementById('cancelTweetBtn');

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
    fetchReleaseNotes(false);
    setupEventListeners();
});

// Setup Event Listeners
function setupEventListeners() {
    // Refresh feed
    refreshBtn.addEventListener('click', () => {
        fetchReleaseNotes(true);
    });

    // Search filter input
    searchInput.addEventListener('input', () => {
        renderFeed();
    });

    // Type filters button click
    typeFilters.addEventListener('click', (e) => {
        const btn = e.target.closest('.filter-btn');
        if (!btn) return;
        
        // Remove active class from all
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        
        activeTypeFilter = btn.dataset.type;
        renderFeed();
    });

    // Multi-select actions
    clearSelectionBtn.addEventListener('click', clearAllSelections);
    tweetSelectedBtn.addEventListener('click', openMultiTweetComposer);

    // Modal close hooks
    closeModalBtn.addEventListener('click', closeTweetComposer);
    cancelTweetBtn.addEventListener('click', closeTweetComposer);
    
    // Character counter logic
    tweetTextarea.addEventListener('input', () => {
        updateCharCounter();
    });

    // Click outside modal to close
    tweetModal.addEventListener('click', (e) => {
        if (e.target === tweetModal) {
            closeTweetComposer();
        }
    });

    // Publish/Launch Tweet button
    publishTweetBtn.addEventListener('click', () => {
        const text = tweetTextarea.value.trim();
        if (text.length === 0) return;
        
        // Open Twitter Web Intent
        const twitterIntentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(twitterIntentUrl, '_blank');
        closeTweetComposer();
    });
}

// Fetch Release Notes from Flask Proxy API
async function fetchReleaseNotes(forceRefresh = false) {
    showLoader();
    try {
        const url = `/api/release-notes${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        const data = await response.json();
        
        if (data.success) {
            rawEntries = data.entries;
            parseEntriesToItems();
            updateStatsCounters();
            
            // Update network status UI
            if (data.fetched_live) {
                syncStatusBadge.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> Live Feed';
                syncStatusBadge.className = 'data-badge';
                statusIndicator.innerHTML = '<i class="fa-solid fa-circle status-dot online"></i> Online';
            } else {
                syncStatusBadge.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> Cached/Offline';
                syncStatusBadge.className = 'data-badge offline-mode';
                statusIndicator.innerHTML = '<i class="fa-solid fa-circle status-dot offline"></i> Offline';
            }
            
            renderFeed();
        } else {
            showErrorState();
        }
    } catch (e) {
        console.error("Failed to load release notes", e);
        showErrorState();
    } finally {
        hideLoader();
    }
}

// Parse Raw XML-Entry HTML content into separate atomic items
function parseEntriesToItems() {
    parsedItems = [];
    let itemIdCounter = 0;
    
    rawEntries.forEach((entry, entryIndex) => {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = entry.content;
        
        let currentItem = null;
        let children = Array.from(tempDiv.childNodes);
        
        children.forEach(node => {
            if (node.nodeName === 'H3') {
                if (currentItem) {
                    parsedItems.push(currentItem);
                }
                
                const type = node.textContent.trim();
                currentItem = {
                    id: `item-${itemIdCounter++}`,
                    date: entry.title, // e.g. "June 17, 2026"
                    updatedRaw: entry.updated,
                    link: entry.link,
                    type: type,
                    typeName: type.toLowerCase(),
                    htmlContent: '',
                    textContent: ''
                };
            } else if (currentItem) {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    currentItem.htmlContent += node.outerHTML;
                    currentItem.textContent += node.textContent;
                } else if (node.nodeType === Node.TEXT_NODE) {
                    currentItem.htmlContent += node.textContent;
                    currentItem.textContent += node.textContent;
                }
            } else {
                // If it doesn't start with H3, create a default "Update" block
                currentItem = {
                    id: `item-${itemIdCounter++}`,
                    date: entry.title,
                    updatedRaw: entry.updated,
                    link: entry.link,
                    type: 'Update',
                    typeName: 'update',
                    htmlContent: node.outerHTML || node.textContent || '',
                    textContent: node.textContent || ''
                };
            }
        });
        
        if (currentItem) {
            parsedItems.push(currentItem);
        }
    });

    // Post-process type strings to map them to categories
    parsedItems.forEach(item => {
        // Normalize categories: Feature, Announcement, Breaking, Issue, Change
        const name = item.typeName;
        if (name.includes('feature')) item.category = 'feature';
        else if (name.includes('announcement')) item.category = 'announcement';
        else if (name.includes('breaking')) item.category = 'breaking';
        else if (name.includes('issue')) item.category = 'issue';
        else if (name.includes('change')) item.category = 'change';
        else item.category = 'unknown';
    });
}

// Update filter selection counts
function updateStatsCounters() {
    const counts = {
        all: parsedItems.length,
        feature: 0,
        announcement: 0,
        breaking: 0,
        issue: 0,
        change: 0
    };
    
    parsedItems.forEach(item => {
        if (counts[item.category] !== undefined) {
            counts[item.category]++;
        }
    });
    
    // Update labels in TUI
    document.getElementById('count-all').textContent = counts.all;
    document.getElementById('count-feature').textContent = counts.feature;
    document.getElementById('count-announcement').textContent = counts.announcement;
    document.getElementById('count-breaking').textContent = counts.breaking;
    document.getElementById('count-issue').textContent = counts.issue;
    document.getElementById('count-change').textContent = counts.change;
}

// Get icon corresponding to category
function getCategoryIcon(category) {
    switch (category) {
        case 'feature': return 'fa-solid fa-wand-magic-sparkles';
        case 'announcement': return 'fa-solid fa-bullhorn';
        case 'breaking': return 'fa-solid fa-triangle-exclamation';
        case 'issue': return 'fa-solid fa-circle-exclamation';
        case 'change': return 'fa-solid fa-arrows-rotate';
        default: return 'fa-solid fa-cube';
    }
}

// Render Timeline Feed
function renderFeed() {
    const searchQuery = searchInput.value.toLowerCase().trim();
    
    // Filter items
    const filteredItems = parsedItems.filter(item => {
        // Apply Type Filter
        if (activeTypeFilter !== 'all' && item.category !== activeTypeFilter) {
            return false;
        }
        
        // Apply Search Keyword Filter
        if (searchQuery) {
            const matchesText = item.textContent.toLowerCase().includes(searchQuery);
            const matchesType = item.type.toLowerCase().includes(searchQuery);
            const matchesDate = item.date.toLowerCase().includes(searchQuery);
            return matchesText || matchesType || matchesDate;
        }
        
        return true;
    });
    
    // Group filtered items by Date (day-group)
    const groupedByDay = {};
    filteredItems.forEach(item => {
        if (!groupedByDay[item.date]) {
            groupedByDay[item.date] = {
                date: item.date,
                link: item.link,
                items: []
            };
        }
        groupedByDay[item.date].items.push(item);
    });
    
    // Reset Timeline
    timeline.innerHTML = '';
    
    // Render Groups
    const dayGroupList = Object.values(groupedByDay);
    
    if (dayGroupList.length === 0) {
        emptyState.style.display = 'flex';
        timeline.style.display = 'none';
        return;
    }
    
    emptyState.style.display = 'none';
    timeline.style.display = 'block';
    
    dayGroupList.forEach(day => {
        const dayEl = document.createElement('div');
        dayEl.className = 'day-group';
        
        let dateId = day.date.replace(/[^a-zA-Z0-9]/g, '_');
        
        dayEl.innerHTML = `
            <div class="day-dot"></div>
            <div class="day-header">
                <h3 class="day-title">
                    ${day.date}
                    <a href="${day.link}" target="_blank" class="day-link" title="Open official release notes page">
                        <i class="fa-solid fa-arrow-up-right-from-square"></i>
                    </a>
                </h3>
            </div>
            <div class="day-cards" id="cards-${dateId}"></div>
        `;
        
        timeline.appendChild(dayEl);
        
        const dayCardsContainer = document.getElementById(`cards-${dateId}`);
        day.items.forEach(item => {
            const isSelected = selectedItemIds.has(item.id);
            const cardEl = document.createElement('div');
            cardEl.className = `update-card ${isSelected ? 'selected' : ''}`;
            cardEl.dataset.id = item.id;
            
            // Build card DOM content
            cardEl.innerHTML = `
                <div class="select-checkbox-wrapper">
                    <div class="custom-checkbox" onclick="toggleItemSelection('${item.id}', event)">
                        <i class="fa-solid fa-check"></i>
                    </div>
                </div>
                <div class="card-details">
                    <div class="card-meta-row">
                        <span class="tag tag-${item.category}">
                            <i class="${getCategoryIcon(item.category)}"></i> ${item.type}
                        </span>
                        <div class="card-actions">
                            <button class="card-btn copy-btn" onclick="copyItemToClipboard('${item.id}', event)" title="Copy Text to Clipboard">
                                <i class="fa-solid fa-copy"></i>
                            </button>
                            <button class="card-btn tweet-btn" onclick="openSingleTweetComposer('${item.id}', event)" title="Tweet about this update">
                                <i class="fa-brands fa-x-twitter"></i>
                            </button>
                        </div>
                    </div>
                    <div class="card-content">
                        ${item.htmlContent}
                    </div>
                </div>
            `;
            
            // Let the card body click toggle selection as well
            cardEl.addEventListener('click', (e) => {
                // Avoid triggers when clicking links or buttons
                if (e.target.closest('a') || e.target.closest('button')) {
                    return;
                }
                toggleItemSelection(item.id);
            });
            
            dayCardsContainer.appendChild(cardEl);
        });
    });
}

// Toggle individual card selections
window.toggleItemSelection = function(id, event) {
    if (event) {
        event.stopPropagation();
    }
    
    if (selectedItemIds.has(id)) {
        selectedItemIds.delete(id);
    } else {
        selectedItemIds.add(id);
    }
    
    // Find the element and toggle class locally for smooth instant update
    const cardEl = document.querySelector(`.update-card[data-id="${id}"]`);
    if (cardEl) {
        cardEl.classList.toggle('selected');
    }
    
    updateSelectionUI();
};

// Clear All selections
function clearAllSelections() {
    selectedItemIds.clear();
    document.querySelectorAll('.update-card').forEach(card => {
        card.classList.remove('selected');
    });
    updateSelectionUI();
}

// Update the floating action card for selections
function updateSelectionUI() {
    const size = selectedItemIds.size;
    selectedCountText.textContent = size;
    
    if (size > 0) {
        multiSelectCard.style.display = 'block';
    } else {
        multiSelectCard.style.display = 'none';
    }
}

// Copy full text details to Clipboard
window.copyItemToClipboard = function(id, event) {
    if (event) event.stopPropagation();
    
    const item = parsedItems.find(i => i.id === id);
    if (!item) return;
    
    const plainText = `[BigQuery - ${item.date}] [${item.type}]\n${item.textContent.trim()}`;
    
    navigator.clipboard.writeText(plainText).then(() => {
        // Temporary feedback on copy button
        const btn = event ? event.currentTarget : null;
        if (btn) {
            const originalHTML = btn.innerHTML;
            btn.innerHTML = '<i class="fa-solid fa-check" style="color: #10b981;"></i>';
            setTimeout(() => {
                btn.innerHTML = originalHTML;
            }, 1500);
        }
    }).catch(err => {
        console.error('Could not copy text: ', err);
    });
};

// Open composer with single item prefilled
window.openSingleTweetComposer = function(id, event) {
    if (event) event.stopPropagation();
    
    const item = parsedItems.find(i => i.id === id);
    if (!item) return;
    
    // Prefill text structure
    const typeLabel = item.type.toUpperCase();
    const cleanText = item.textContent.replace(/\s+/g, ' ').trim();
    
    // Formulate a compact preview
    const linkUrl = item.link;
    const headerStr = `BigQuery ${item.category === 'feature' ? 'Feature' : 'Update'} (${item.date}): `;
    const hashtags = `\n#BigQuery #GoogleCloud`;
    
    // Calculate remaining chars for details
    const baseLength = headerStr.length + linkUrl.length + hashtags.length + 5; // +5 for formatting
    const maxDescLength = 280 - baseLength;
    
    let desc = cleanText;
    if (desc.length > maxDescLength) {
        desc = desc.substring(0, maxDescLength - 3) + '...';
    }
    
    const tweetText = `${headerStr}"${desc}"\nRead more: ${linkUrl}${hashtags}`;
    
    openTweetModal(tweetText, `Update regarding ${item.type} on ${item.date}`);
};

// Open composer with multiple items grouped
function openMultiTweetComposer() {
    if (selectedItemIds.size === 0) return;
    
    const items = parsedItems.filter(i => selectedItemIds.has(i.id));
    
    let tweetText = `BigQuery Release Radar Updates:\n`;
    let lineItems = '';
    
    items.forEach((item, index) => {
        const itemShort = item.textContent.replace(/\s+/g, ' ').trim();
        const shortDesc = itemShort.length > 50 ? itemShort.substring(0, 47) + '...' : itemShort;
        lineItems += `${index + 1}. [${item.type}] ${shortDesc}\n`;
    });
    
    // Attach details, links, hashtags
    const linkUrl = items[0].link; // Use first link as reference
    const footer = `Details: ${linkUrl}\n#BigQuery #GoogleCloud`;
    
    // Assemble
    let fullText = tweetText + lineItems + footer;
    
    // If too long, prune lines
    if (fullText.length > 280) {
        lineItems = '';
        items.forEach((item, index) => {
            lineItems += `• [${item.type}] ${item.date}\n`;
        });
        fullText = `New BigQuery Releases:\n` + lineItems + footer;
        
        // Truncate hard if still exceeds
        if (fullText.length > 280) {
            fullText = fullText.substring(0, 277) + '...';
        }
    }
    
    openTweetModal(fullText, `Selected ${items.length} items summarized`);
}

// Open Composer Modal
function openTweetModal(text, previewDesc) {
    tweetTextarea.value = text;
    tweetPreview.textContent = previewDesc;
    tweetModal.style.display = 'flex';
    updateCharCounter();
}

// Close Composer Modal
function closeTweetComposer() {
    tweetModal.style.display = 'none';
}

// Update char counter status
function updateCharCounter() {
    const len = tweetTextarea.value.length;
    charCount.textContent = len;
    
    const counterWrapper = document.querySelector('.char-counter-wrapper');
    
    if (len > 280) {
        counterWrapper.className = 'char-counter-wrapper danger';
        publishTweetBtn.disabled = true;
        publishTweetBtn.style.opacity = 0.5;
        publishTweetBtn.style.cursor = 'not-allowed';
    } else {
        publishTweetBtn.disabled = false;
        publishTweetBtn.style.opacity = 1;
        publishTweetBtn.style.cursor = 'pointer';
        
        if (len > 250) {
            counterWrapper.className = 'char-counter-wrapper warning';
        } else {
            counterWrapper.className = 'char-counter-wrapper';
        }
    }
}

// Show/Hide loaders
function showLoader() {
    loader.style.display = 'flex';
    timeline.style.display = 'none';
    emptyState.style.display = 'none';
    refreshIcon.classList.add('spin');
    refreshBtn.disabled = true;
}

function hideLoader() {
    loader.style.display = 'none';
    refreshIcon.classList.remove('spin');
    refreshBtn.disabled = false;
}

function showErrorState() {
    emptyState.style.display = 'flex';
    emptyState.innerHTML = `
        <i class="fa-solid fa-circle-exclamation empty-icon" style="color: var(--tag-breaking);"></i>
        <h3>Failed to fetch updates</h3>
        <p>There was a connection issue. Please check your network or try refreshing again.</p>
    `;
    timeline.style.display = 'none';
}
