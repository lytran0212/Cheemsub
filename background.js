// Background Script Bridge for Cross-Website Video Flashcard Access
// This script enables video flashcards to work across different websites

console.log('CHEEMSUB Background Script Bridge starting...');

// Central video registry stored in Chrome Storage
let videoRegistry = {};
let crossSiteAccessLog = {};
let isInitialized = false;

// Initialize background script
async function initializeBackground() {
    if (isInitialized) return;
    
    try {
        // Load existing registry from Chrome Storage
        const result = await chrome.storage.local.get(['videoRegistry', 'crossSiteAccessLog']);
        videoRegistry = result.videoRegistry || {};
        crossSiteAccessLog = result.crossSiteAccessLog || {};
        
        console.log('Background Script initialized with', Object.keys(videoRegistry).length, 'videos');
        isInitialized = true;
    } catch (error) {
        console.error('Failed to initialize background script:', error);
    }
}

// Save registry to Chrome Storage
async function saveRegistry() {
    try {
        await chrome.storage.local.set({
            videoRegistry: videoRegistry,
            crossSiteAccessLog: crossSiteAccessLog
        });
    } catch (error) {
        console.error('Failed to save registry:', error);
    }
}

// Get IndexedDB from specific origin
async function getOriginIndexedDB(origin, dbName = 'CheemsUbs_VideoStorage') {
    try {
        // Execute script in the context of the origin tab
        const tabs = await chrome.tabs.query({url: `*://${origin}/*`});
        
        if (tabs.length === 0) {
            console.warn(`No tabs found for origin: ${origin}`);
            return null;
        }
        
        // Use the first matching tab
        const tab = tabs[0];
        
        const result = await chrome.scripting.executeScript({
            target: {tabId: tab.id},
            func: async (dbName) => {
                return new Promise((resolve, reject) => {
                    const request = indexedDB.open(dbName, 2);
                    
                    request.onerror = () => reject(request.error);
                    request.onsuccess = () => {
                        const db = request.result;
                        resolve({
                            success: true,
                            dbName: db.name,
                            version: db.version,
                            objectStoreNames: Array.from(db.objectStoreNames)
                        });
                    };
                });
            },
            args: [dbName]
        });
        
        return result[0]?.result;
    } catch (error) {
        console.error(`Failed to access IndexedDB for origin ${origin}:`, error);
        return null;
    }
}

// Get video data from origin website's IndexedDB  
async function getVideoFromOrigin(videoId, sourceOrigin) {
    try {
        const tabs = await chrome.tabs.query({url: `*://${sourceOrigin}/*`});
        
        if (tabs.length === 0) {
            console.warn(`No tabs found for origin: ${sourceOrigin}`);
            return { 
                success: false, 
                error: `Không tìm thấy tab nào từ ${sourceOrigin}. Hãy mở lại trang web gốc để xem video.` 
            };
        }
        
        const tab = tabs[0];
        console.log(`Found tab for ${sourceOrigin}: ${tab.id}`);
        
        const result = await chrome.scripting.executeScript({
            target: {tabId: tab.id},
            func: async (videoId) => {
                try {
                    // Initialize video storage  
                    const dbRequest = indexedDB.open('CheemsUbs_VideoStorage', 2);
                    
                    const db = await new Promise((resolve, reject) => {
                        dbRequest.onerror = () => reject(dbRequest.error);
                        dbRequest.onsuccess = () => resolve(dbRequest.result);
                    });
                    
                    // Get video record
                    const videoTransaction = db.transaction(['videos'], 'readonly');
                    const videoStore = videoTransaction.objectStore('videos');
                    const videoRequest = videoStore.get(String(videoId));
                    
                    const videoRecord = await new Promise((resolve, reject) => {
                        videoRequest.onsuccess = () => resolve(videoRequest.result);
                        videoRequest.onerror = () => reject(videoRequest.error);
                    });
                    
                    if (!videoRecord) {
                        return { success: false, error: 'Video record not found in IndexedDB' };
                    }
                    
                    // Get recording data
                    const recordingRequest = indexedDB.open('CheemsRecordings', 1);
                    const recordingDB = await new Promise((resolve, reject) => {
                        recordingRequest.onerror = () => reject(recordingRequest.error);
                        recordingRequest.onsuccess = () => resolve(recordingRequest.result);
                    });
                    
                    const recTransaction = recordingDB.transaction(['recordings'], 'readonly');
                    const recStore = recTransaction.objectStore('recordings');
                    const recRequest = recStore.get(videoRecord.recordingId);
                    
                    const recording = await new Promise((resolve, reject) => {
                        recRequest.onsuccess = () => resolve(recRequest.result);
                        recRequest.onerror = () => reject(recRequest.error);
                    });
                    
                    if (!recording) {
                        return { success: false, error: 'Video recording data not found' };
                    }
                    
                    // Convert Blob to base64 for transfer
                    const arrayBuffer = await recording.videoData.arrayBuffer();
                    const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));
                    
                    return {
                        success: true,
                        videoData: {
                            videoBase64: base64,
                            videoType: recording.videoData.type,
                            metadata: {
                                term: videoRecord.term,
                                definition: videoRecord.definition,
                                example: videoRecord.example,
                                duration: recording.duration,
                                quality: recording.quality,
                                sourceWebsite: videoRecord.sourceWebsite,
                                createdAt: videoRecord.createdAt
                            },
                            flashcardSettings: videoRecord.flashcardSettings
                        }
                    };
                    
                } catch (error) {
                    console.error('Script execution error:', error);
                    return { success: false, error: `Lỗi truy cập dữ liệu: ${error.message}` };
                }
            },
            args: [videoId]
        });
        
        if (!result || result.length === 0) {
            return { success: false, error: 'Script execution failed - no result returned' };
        }
        
        return result[0]?.result;
    } catch (error) {
        console.error(`Failed to get video from origin ${sourceOrigin}:`, error);
        
        // Handle specific permission errors
        if (error.message.includes('Cannot access contents') || 
            error.message.includes('permission') ||
            error.message.includes('host_permissions')) {
            return { 
                success: false, 
                error: `Extension cần quyền truy cập trang ${sourceOrigin}. Hãy cấp quyền trong cài đặt extension và thử lại.`
            };
        }
        
        if (error.message.includes('No tab with id')) {
            return { 
                success: false, 
                error: `Tab từ ${sourceOrigin} đã bị đóng. Hãy mở lại trang web gốc để xem video.`
            };
        }
        
        return { 
            success: false, 
            error: `Không thể truy cập video từ ${sourceOrigin}: ${error.message}`
        };
    }
}

// Cache video data to target website
async function cacheVideoToTarget(videoId, videoData, targetOrigin) {
    try {
        const tabs = await chrome.tabs.query({url: `*://${targetOrigin}/*`});
        
        if (tabs.length === 0) {
            console.warn(`No tabs found for target origin: ${targetOrigin}`);
            return false;
        }
        
        const tab = tabs[0];
        
        const result = await chrome.scripting.executeScript({
            target: {tabId: tab.id},
            func: async (videoId, videoData) => {
                try {
                    // Convert base64 back to Blob
                    const binaryString = atob(videoData.videoBase64);
                    const bytes = new Uint8Array(binaryString.length);
                    for (let i = 0; i < binaryString.length; i++) {
                        bytes[i] = binaryString.charCodeAt(i);
                    }
                    const videoBlob = new Blob([bytes], { type: videoData.videoType });
                    
                    // Initialize video storage
                    const dbRequest = indexedDB.open('CheemsUbs_VideoStorage', 2);
                    
                    const db = await new Promise((resolve, reject) => {
                        dbRequest.onerror = () => reject(dbRequest.error);
                        dbRequest.onsuccess = () => resolve(dbRequest.result);
                        dbRequest.onupgradeneeded = (event) => {
                            const db = event.target.result;
                            if (!db.objectStoreNames.contains('videoCache')) {
                                const cacheStore = db.createObjectStore('videoCache', { keyPath: 'videoId' });
                                cacheStore.createIndex('lastAccessed', 'lastAccessed', { unique: false });
                                cacheStore.createIndex('website', 'website', { unique: false });
                            }
                        };
                    });
                    
                    // Cache video data
                    const cacheData = {
                        videoId: videoId,
                        videoBlob: videoBlob,
                        metadata: videoData.metadata,
                        flashcardSettings: videoData.flashcardSettings,
                        website: window.location.hostname,
                        lastAccessed: new Date(),
                        cachedAt: new Date()
                    };
                    
                    const transaction = db.transaction(['videoCache'], 'readwrite');
                    const store = transaction.objectStore('videoCache');
                    await new Promise((resolve, reject) => {
                        const request = store.put(cacheData);
                        request.onsuccess = () => resolve(request.result);
                        request.onerror = () => reject(request.error);
                    });
                    
                    return { success: true };
                    
                } catch (error) {
                    return { success: false, error: error.message };
                }
            },
            args: [videoId, videoData]
        });
        
        return result[0]?.result?.success || false;
    } catch (error) {
        console.error(`Failed to cache video to target ${targetOrigin}:`, error);
        return false;
    }
}

// Register video in central registry
function registerVideo(videoId, metadata) {
    videoRegistry[videoId] = {
        ...metadata,
        registeredAt: new Date().toISOString()
    };
    
    // Initialize access log
    if (!crossSiteAccessLog[videoId]) {
        crossSiteAccessLog[videoId] = [];
    }
    
    saveRegistry();
    console.log(`Registered video ${videoId} from ${metadata.sourceWebsite}`);
}

// Log cross-site access
function logAccess(videoId, targetWebsite) {
    if (!crossSiteAccessLog[videoId]) {
        crossSiteAccessLog[videoId] = [];
    }
    
    crossSiteAccessLog[videoId].push({
        website: targetWebsite,
        accessTime: new Date().toISOString()
    });
    
    // Keep only last 10 access logs per video
    if (crossSiteAccessLog[videoId].length > 10) {
        crossSiteAccessLog[videoId] = crossSiteAccessLog[videoId].slice(-10);
    }
    
    saveRegistry();
}

// Message handler for cross-website video operations
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    console.log(`[Background] Received message: ${request.action} from ${sender.tab?.url}`);
    console.log(`[Background] Request details:`, request);
    
    (async () => {
        await initializeBackground();
        console.log(`[Background] Initialization complete. Registry size: ${Object.keys(videoRegistry).length}`);
        
        try {
            switch (request.action) {
                case 'registerVideo':
                    console.log(`[Background] Registering video ${request.videoId}:`, request.metadata);
                    registerVideo(request.videoId, request.metadata);
                    sendResponse({ success: true });
                    break;
                case 'ankiInvoke': {
                    const { ankiPayload, hosts } = request;
                    const tryHosts = hosts && Array.isArray(hosts) ? hosts : ['http://127.0.0.1:8765','http://localhost:8765'];
                    let lastErr = null;
                    for (const h of tryHosts) {
                        try {
                            const r = await fetch(h, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(ankiPayload) });
                            const j = await r.json();
                            if (j.error) throw new Error(j.error);
                            sendResponse({ success:true, data:j.result, host:h });
                            return;
                        } catch(e){ lastErr = e; }
                    }
                    sendResponse({ success:false, error: lastErr? lastErr.message : 'Unknown proxy error'});
                    break;
                }
                    
                case 'getVideoRegistry':
                    console.log(`[Background] Returning video registry with ${Object.keys(videoRegistry).length} videos`);
                    sendResponse({ 
                        success: true, 
                        registry: videoRegistry,
                        registryKeys: Object.keys(videoRegistry)
                    });
                    break;
                    
                case 'getCrossWebsiteVideo':
                    const videoId = request.videoId;
                    const targetOrigin = new URL(sender.tab.url).hostname;
                    
                    console.log(`[Background] getCrossWebsiteVideo request:`, {
                        videoId,
                        targetOrigin,
                        registryKeys: Object.keys(videoRegistry),
                        hasVideo: !!videoRegistry[videoId]
                    });
                    
                    // Check if video exists in registry
                    if (!videoRegistry[videoId]) {
                        console.error(`[Background] Video ${videoId} not found in registry. Available videos:`, Object.keys(videoRegistry));
                        sendResponse({ success: false, error: 'Video not found in registry' });
                        return;
                    }
                    
                    const sourceOrigin = videoRegistry[videoId].sourceWebsite;
                    console.log(`[Background] Fetching video ${videoId} from ${sourceOrigin} for ${targetOrigin}`);
                    
                    // Get video from source origin
                    const videoResult = await getVideoFromOrigin(videoId, sourceOrigin);
                    
                    if (!videoResult?.success) {
                        sendResponse({ success: false, error: videoResult?.error || 'Failed to fetch video' });
                        return;
                    }
                    
                    // Cache to target origin for future use
                    const cacheSuccess = await cacheVideoToTarget(videoId, videoResult.videoData, targetOrigin);
                    if (cacheSuccess) {
                        console.log(`Successfully cached video ${videoId} to ${targetOrigin}`);
                    }
                    
                    // Log access
                    logAccess(videoId, targetOrigin);
                    
                    sendResponse({ 
                        success: true, 
                        videoData: videoResult.videoData,
                        cached: cacheSuccess
                    });
                    break;
                    
                case 'getVideoRegistry':
                    sendResponse({ 
                        success: true, 
                        registry: videoRegistry,
                        accessLog: crossSiteAccessLog
                    });
                    break;
                    
                case 'getRegistryStats':
                    const stats = {
                        totalVideos: Object.keys(videoRegistry).length,
                        websites: [...new Set(Object.values(videoRegistry).map(v => v.sourceWebsite))],
                        totalAccesses: Object.values(crossSiteAccessLog).reduce((sum, logs) => sum + logs.length, 0),
                        recentVideos: Object.entries(videoRegistry)
                            .sort(([,a], [,b]) => new Date(b.registeredAt) - new Date(a.registeredAt))
                            .slice(0, 5)
                            .map(([id, data]) => ({id, ...data}))
                    };
                    
                    sendResponse({ success: true, stats });
                    break;
                    
                default:
                    sendResponse({ success: false, error: 'Unknown action' });
            }
        } catch (error) {
            console.error('Background script error:', error);
            sendResponse({ success: false, error: error.message });
        }
    })();
    
    return true; // Keep message channel open for async response
});

// Initialize when background script starts
initializeBackground();

console.log('CHEEMSUB Background Script Bridge ready!');