// Content script for Cheemsubs Extension
// This script runs on all web pages and handles subtitle display on videos

// Load Google Fonts for better compatibility
function loadGoogleFonts() {
    if (!document.getElementById('cheemsubs-fonts')) {
        const link = document.createElement('link');
        link.id = 'cheemsubs-fonts';
        link.rel = 'stylesheet';
        link.href = 'https://fonts.googleapis.com/css2?family=Kosugi+Maru&family=Yuji+Mai&family=Cherry+Bomb+One&family=RocknRoll+One&family=Zen+Kurenaido&family=Stick&family=Yuji+Syuku&family=Zen+Maru+Gothic&family=Kiwi+Maru&family=New+Tegomin&family=Kaisei+HarunoUmi&family=DotGothic16&family=Yusei+Magic&family=Hachi+Maru+Pop&display=swap';
        document.head.appendChild(link);
    }
}

// Initialize font loading
loadGoogleFonts();

// Image cache and preloading system for better performance
const imageCache = new Map();
const imagePreloadQueue = [
    'stickers/con mắt (show hide controls).png',
    'stickers/full screen simulator.png', 
    'stickers/pause.png',
    'stickers/play.png',
    'stickers/rewind 3s.png',
    'stickers/wind 3s.png',
    'stickers/loop 1.png',
    'stickers/loop 2.png', 
    'stickers/loop 3.png',
    'stickers/copy.png',
    'stickers/bookmark.png',
    'stickers/shortcut button.png',
    'stickers/cache history.png',
    'stickers/vocabulary sheet.png',
    'stickers/previous sub.png',
    'stickers/next sub.png',
    'stickers/settings.png',
    'stickers/subtitle up.png',
    'stickers/subtitle down.png',
    'stickers/list.png',
    'stickers/previous card.png',
    'stickers/next card.png',
    'stickers/edit.png',
    'stickers/close.png',
    'stickers/time.png'
];

// Preload images for instant access
function preloadImages() {
    imagePreloadQueue.forEach(imagePath => {
        if (!imageCache.has(imagePath)) {
            const img = new Image();
            const fullPath = chrome.runtime.getURL(imagePath);
            img.onload = () => {
                imageCache.set(imagePath, fullPath);
            };
            img.onerror = () => {
                console.warn(`Failed to preload image: ${imagePath}`);
                // Still cache the URL even if loading fails for future attempts
                imageCache.set(imagePath, fullPath);
            };
            img.src = fullPath;
        }
    });
}

// Get cached image URL or fallback to runtime URL
function getCachedImageURL(imagePath) {
    return imageCache.get(imagePath) || chrome.runtime.getURL(imagePath);
}

// Initialize image preloading when script loads
preloadImages();

// ==================== VIDEO RECORDING SYSTEM ====================

// IndexedDB for video recordings storage
let recordingsDB = null;

// Storage configuration optimized for vocabulary flashcards
const STORAGE_LIMITS = {
    maxRecordingDuration: 60, // 1 minute (perfect for vocabulary examples)
    maxFileSize: 10 * 1024 * 1024, // 10MB per video
    maxTotalStorage: 1024 * 1024 * 1024, // 1GB total storage
    maxRecordings: 1000, // Support many short vocabulary videos
    flashcardOptimized: true // Flag for flashcard-specific optimizations
};

// Quality presets optimized for vocabulary flashcards
const QUALITY_PRESETS = {
    high: { width: 1280, height: 720, bitrate: 3000000, fps: 24 }, // Reduced FPS for performance
    medium: { width: 854, height: 480, bitrate: 1500000, fps: 24 }, // Optimal for vocabulary
    low: { width: 640, height: 360, bitrate: 800000, fps: 20 }, // Compact for mobile
    flashcard: { width: 854, height: 480, bitrate: 1200000, fps: 20 } // Optimized flashcard preset
};

// Current recording state
let currentRecorder = null;
let recordingCanvas = null;
let recordingInterval = null;

// Initialize IndexedDB for recordings
async function initRecordingsDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('CheemsRecordings', 1);
        
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            recordingsDB = request.result;
            resolve(recordingsDB);
        };
        
        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            
            // Create recordings store
            if (!db.objectStoreNames.contains('recordings')) {
                const recordingsStore = db.createObjectStore('recordings', { keyPath: 'id' });
                recordingsStore.createIndex('timestamp', 'createdAt');
                recordingsStore.createIndex('url', 'originalUrl');
                recordingsStore.createIndex('duration', 'duration');
                recordingsStore.createIndex('noteId', 'noteId');
            }
        };
    });
}

// Save recording to IndexedDB
async function saveRecording(recordingBlob, metadata) {
    if (!recordingsDB) await initRecordingsDB();
    
    const id = 'rec_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    
    const recording = {
        id: id,
        videoData: recordingBlob,
        originalUrl: window.location.href,
        startTime: metadata.startTime,
        endTime: metadata.endTime,
        duration: metadata.endTime - metadata.startTime,
        videoTitle: document.title,
        createdAt: new Date(),
        fileSize: recordingBlob.size,
        noteId: metadata.noteId || null,
        quality: metadata.quality || 'medium'
    };
    
    return new Promise((resolve, reject) => {
        const transaction = recordingsDB.transaction(['recordings'], 'readwrite');
        const store = transaction.objectStore('recordings');
        const request = store.add(recording);
        
        request.onsuccess = () => resolve(id);
        request.onerror = () => reject(request.error);
    });
}

// Load recording by ID
async function loadRecording(recordingId) {
    if (!recordingsDB) await initRecordingsDB();
    
    return new Promise((resolve, reject) => {
        const transaction = recordingsDB.transaction(['recordings'], 'readonly');
        const store = transaction.objectStore('recordings');
        const request = store.get(recordingId);
        
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

// Video storage database for vocabulary flashcard videos
let videoStorageDB = null;

async function initVideoStorage() {
    if (videoStorageDB) return videoStorageDB;
    
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('CheemsUbs_VideoStorage', 2); // Version 2 for flashcard support
        
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            videoStorageDB = request.result;
            resolve(videoStorageDB);
        };
        
        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            
            // Main videos store
            if (!db.objectStoreNames.contains('videos')) {
                const store = db.createObjectStore('videos', { keyPath: 'noteId' });
                store.createIndex('recordingId', 'recordingId', { unique: false });
                store.createIndex('createdAt', 'createdAt', { unique: false });
                store.createIndex('term', 'term', { unique: false });
                store.createIndex('website', 'sourceWebsite', { unique: false });
            }
            
            // Flashcard settings store
            if (!db.objectStoreNames.contains('flashcardSettings')) {
                const settingsStore = db.createObjectStore('flashcardSettings', { keyPath: 'id' });
                settingsStore.createIndex('userId', 'userId', { unique: false });
            }
            
            // Cross-website sync store
            if (!db.objectStoreNames.contains('videoCache')) {
                const cacheStore = db.createObjectStore('videoCache', { keyPath: 'videoId' });
                cacheStore.createIndex('lastAccessed', 'lastAccessed', { unique: false });
                cacheStore.createIndex('website', 'website', { unique: false });
            }
        };
    });
}

// Enhanced save function for flashcard videos with background bridge registration
async function saveVideoRecord(videoRecord) {
    if (!videoStorageDB) await initVideoStorage();
    
    // Enhance record for flashcard support
    const enhancedRecord = {
        ...videoRecord,
        sourceWebsite: window.location.hostname,
        sourceUrl: window.location.href,
        isFlashcardVideo: true,
        flashcardSettings: {
            autoPlay: true,
            loop: true,
            showControls: false,
            playbackSpeed: 1.0,
            volume: 0.8,
            ...videoRecord.flashcardSettings
        },
        lastAccessed: new Date(),
        accessCount: 0
    };
    
    return new Promise((resolve, reject) => {
        const transaction = videoStorageDB.transaction(['videos'], 'readwrite');
        const store = transaction.objectStore('videos');
        const request = store.put(enhancedRecord);
        
        request.onsuccess = async () => {
            // Register video in background script for cross-website access
            try {
                await chrome.runtime.sendMessage({
                    action: 'registerVideo',
                    videoId: enhancedRecord.noteId,
                    metadata: {
                        term: enhancedRecord.term,
                        definition: enhancedRecord.definition,
                        example: enhancedRecord.example,
                        sourceWebsite: enhancedRecord.sourceWebsite,
                        sourceUrl: enhancedRecord.sourceUrl,
                        createdAt: enhancedRecord.createdAt,
                        flashcardSettings: enhancedRecord.flashcardSettings
                    }
                });
                console.log('Video registered in background bridge:', enhancedRecord.noteId);
            } catch (error) {
                console.warn('Failed to register video in background:', error);
            }
            
            resolve(request.result);
        };
        request.onerror = () => reject(request.error);
    });
}

// Cache video for cross-website access
async function cacheVideoForCrossWebsite(videoRecord) {
    try {
        const recording = await loadRecording(videoRecord.recordingId);
        if (!recording) return;
        
        const cacheData = {
            videoId: videoRecord.noteId,
            videoBlob: recording.videoData,
            metadata: {
                term: videoRecord.term,
                definition: videoRecord.definition,
                example: videoRecord.example,
                duration: recording.duration,
                quality: recording.quality
            },
            website: window.location.hostname,
            lastAccessed: new Date(),
            flashcardSettings: videoRecord.flashcardSettings
        };
        
        const transaction = videoStorageDB.transaction(['videoCache'], 'readwrite');
        const store = transaction.objectStore('videoCache');
        await store.put(cacheData);
        
    } catch (error) {
        console.warn('Failed to cache video for cross-website:', error);
    }
}

async function loadVideoRecord(noteId) {
    if (!videoStorageDB) await initVideoStorage();
    
    return new Promise((resolve, reject) => {
        const transaction = videoStorageDB.transaction(['videos'], 'readonly');
        const store = transaction.objectStore('videos');
        const request = store.get(String(noteId));
        
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function deleteVideoRecord(noteId) {
    if (!videoStorageDB) await initVideoStorage();
    
    return new Promise((resolve, reject) => {
        const transaction = videoStorageDB.transaction(['videos'], 'readwrite');
        const store = transaction.objectStore('videos');
        const request = store.delete(String(noteId));
        
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

// Delete recording from CheemsRecordings database
async function deleteRecording(recordingId) {
    if (!recordingsDB) await initRecordingsDB();
    
    return new Promise((resolve, reject) => {
        const transaction = recordingsDB.transaction(['recordings'], 'readwrite');
        const store = transaction.objectStore('recordings');
        const request = store.delete(recordingId);
        
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

// Load recordings for note
async function loadRecordingsForNote(noteId) {
    if (!recordingsDB) await initRecordingsDB();
    
    return new Promise((resolve, reject) => {
        const transaction = recordingsDB.transaction(['recordings'], 'readonly');
        const store = transaction.objectStore('recordings');
        const index = store.index('noteId');
        const request = index.getAll(noteId);
        
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

// Check recording capability
function canRecordVideo() {
    try {
        const video = document.querySelector('video');
        if (!video) return false;
        
        // Check MediaRecorder support
        if (!window.MediaRecorder) return false;
        
        return !!detectPreferredRecordingMime();
    } catch (error) {
        console.warn('Video recording capability check failed:', error);
        return false;
    }
}

// Preferred MIME detection (prioritize MP4 for AnkiMobile compatibility)
function detectPreferredRecordingMime() {
    const candidates = [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2', // H.264 baseline + AAC
        'video/mp4;codecs=avc1.42E01E',            // Video only
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=vp8'
    ];
    for (const t of candidates) {
        try { if (MediaRecorder.isTypeSupported(t)) return t; } catch(_) {}
    }
    return null;
}

// Lazy ffmpeg loader (only if webm must be converted)
let ffmpegLoaderPromise = null;
async function loadFFmpegWasm() {
    if (ffmpegLoaderPromise) return ffmpegLoaderPromise;
    ffmpegLoaderPromise = new Promise(async (resolve, reject) => {
        try {
            if (window.createFFmpeg) return resolve();
            const script = document.createElement('script');
            script.src = 'https://unpkg.com/@ffmpeg/ffmpeg@0.12.6/dist/ffmpeg.min.js';
            script.onload = () => resolve();
            script.onerror = reject;
            document.head.appendChild(script);
        } catch (e) { reject(e); }
    });
    return ffmpegLoaderPromise;
}

async function transcodeWebMToMp4(webmBlob) {
    try {
        await loadFFmpegWasm();
        if (!window.createFFmpeg) throw new Error('FFmpeg WASM not available');
        const { createFFmpeg, fetchFile } = window.FFmpeg || window;
        const ffmpeg = createFFmpeg({ log: false });
        if (!ffmpeg.isLoaded()) await ffmpeg.load();
        const data = await fetchFile(webmBlob);
        ffmpeg.FS('writeFile', 'input.webm', data);
        // Fast transcode: copy video if possible, re-mux; fallback encode
        try {
            await ffmpeg.run('-i', 'input.webm', '-c', 'copy', 'output.mp4');
        } catch(_) {
            await ffmpeg.run('-i', 'input.webm', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-an', 'output.mp4');
        }
        const mp4Data = ffmpeg.FS('readFile', 'output.mp4');
        return new Blob([mp4Data.buffer], { type: 'video/mp4' });
    } catch (e) {
        console.warn('Transcode failed:', e);
        return null;
    }
}

// Create canvas for clean video recording
function createRecordingCanvas(video) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { 
        alpha: false,
        desynchronized: true,
        willReadFrequently: false
    });
    
    // Set canvas size to match video with reasonable max resolution
    const maxWidth = 1920;
    const maxHeight = 1080;
    let width = video.videoWidth || 1280;
    let height = video.videoHeight || 720;
    
    // Scale down if too large to improve performance
    if (width > maxWidth || height > maxHeight) {
        const ratio = Math.min(maxWidth / width, maxHeight / height);
        width = Math.floor(width * ratio);
        height = Math.floor(height * ratio);
    }
    
    canvas.width = width;
    canvas.height = height;
    
    // Optimize canvas for video recording
    canvas.style.imageRendering = 'auto';
    
    return { canvas, ctx };
}

// ==================== RECORD PRE-WARM SYSTEM (low-overhead) ====================
// Keep a lightweight canvas+stream warmed up so actual recording starts instantly.
// Draw loop runs at low FPS and pauses when video pauses or page hidden.
let prewarmState = {
    enabled: true,
    fps: 24, // match default presets for reuse
    canvas: null,
    ctx: null,
    stream: null,
    rafId: null,
    video: null,
    active: false,
    lastDraw: 0
};

function startPrewarm(video) {
    try {
        if (!prewarmState.enabled || !video) return;
        if (prewarmState.active && prewarmState.video === video) return;
        // Create/resize canvas to flashcard preset for minimal cost
        const preset = QUALITY_PRESETS?.flashcard || { width: 854, height: 480 };
        if (!prewarmState.canvas || !prewarmState.ctx) {
            const { canvas, ctx } = createRecordingCanvas(video);
            prewarmState.canvas = canvas;
            prewarmState.ctx = ctx;
        }
        const c = prewarmState.canvas; const ctx = prewarmState.ctx;
        if (c.width !== preset.width || c.height !== preset.height) {
            c.width = preset.width; c.height = preset.height;
        }
        // Initialize with black frame
        try { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, c.width, c.height); } catch(_){}
        // Ensure stream exists
        if (!prewarmState.stream) {
            prewarmState.stream = c.captureStream(prewarmState.fps);
        }
        // Try attach audio track once
        try {
            const vStream = video.captureStream?.();
            if (vStream) {
                const a = vStream.getAudioTracks?.() || [];
                const hasAudio = prewarmState.stream.getAudioTracks().length > 0;
                if (!hasAudio && a.length > 0) prewarmState.stream.addTrack(a[0]);
            }
        } catch(_) { /* ignore audio errors */ }
        prewarmState.video = video;
        prewarmState.active = true;
        prewarmState.lastDraw = 0;

        // Visibility-aware low-FPS loop
        const targetInterval = 1000 / Math.max(8, Math.min(prewarmState.fps, 24));
        const draw = (t) => {
            prewarmState.rafId = null;
            if (!prewarmState.active || document.hidden || !prewarmState.video) return;
            if (!prewarmState.lastDraw || (t - prewarmState.lastDraw) >= targetInterval) {
                try { ctx.drawImage(video, 0, 0, c.width, c.height); } catch(_){}
                prewarmState.lastDraw = t;
            }
            prewarmState.rafId = requestAnimationFrame(draw);
        };
        if (!prewarmState.rafId) prewarmState.rafId = requestAnimationFrame(draw);
        // Pause when tab hidden; resume when visible
        const visHandler = () => {
            if (document.hidden) {
                if (prewarmState.rafId) { cancelAnimationFrame(prewarmState.rafId); prewarmState.rafId = null; }
            } else if (prewarmState.active && !prewarmState.rafId) {
                prewarmState.rafId = requestAnimationFrame((t)=>{
                    prewarmState.lastDraw = 0; draw(t);
                });
            }
        };
        document.removeEventListener('visibilitychange', visHandler);
        document.addEventListener('visibilitychange', visHandler, { passive: true });
        // Log once
        try { console.debug('[Prewarm] started'); } catch(_){}
    } catch(e) { /* noop */ }
}

function pausePrewarm() {
    prewarmState.active = false;
    if (prewarmState.rafId) { cancelAnimationFrame(prewarmState.rafId); prewarmState.rafId = null; }
}

function resumePrewarm() {
    if (prewarmState.enabled && prewarmState.video) startPrewarm(prewarmState.video);
}

function getPrewarmForRecording(video, preset) {
    if (!prewarmState.enabled || !prewarmState.canvas || !prewarmState.stream) return null;
    // Ensure canvas matches requested preset
    const c = prewarmState.canvas;
    if (preset && (c.width !== preset.width || c.height !== preset.height)) {
        c.width = preset.width; c.height = preset.height;
        try { prewarmState.ctx.fillStyle = '#000'; prewarmState.ctx.fillRect(0,0,c.width,c.height); } catch(_){}
    }
    // Make sure prewarm is using the same video reference
    if (!prewarmState.video) prewarmState.video = video;
    return { canvas: prewarmState.canvas, ctx: prewarmState.ctx, stream: prewarmState.stream };
}

// Wire to DOM video lifecycle
function wirePrewarmToFirstVideo() {
    const findVideo = () => document.querySelector('video');
    let v = findVideo();
    const attach = (video) => {
        if (!video || video.__cheem_prewarm_bound) return;
        video.__cheem_prewarm_bound = true;
        video.addEventListener('play', () => startPrewarm(video));
        video.addEventListener('pause', () => pausePrewarm());
        video.addEventListener('ended', () => pausePrewarm());
        if (!video.paused) startPrewarm(video);
    };
    if (v) attach(v);
    // Observe DOM for late-loaded videos
    const mo = new MutationObserver(() => {
        v = findVideo();
        if (v) attach(v);
    });
    try { mo.observe(document.documentElement || document.body, { childList: true, subtree: true }); } catch(_){}
}

// Debug toggle
window.toggleCheemsubPrewarm = function(on) {
    if (typeof on === 'boolean') prewarmState.enabled = on; else prewarmState.enabled = !prewarmState.enabled;
    if (!prewarmState.enabled) pausePrewarm(); else resumePrewarm();
    showNotification('Prewarm ' + (prewarmState.enabled ? 'ON' : 'OFF'));
};

// ==================== FLASHCARD VIDEO PLAYER ====================

// Compact video player for flashcards that works on any website
class FlashcardVideoPlayer {
    constructor(videoData, settings = {}) {
        this.videoData = videoData;
        this.settings = {
            autoPlay: true,
            loop: true,
            showControls: false,
            playbackSpeed: 1.0,
            volume: 0.8,
            width: 300,
            height: 200,
            position: 'bottom-right',
            ...settings
        };
        this.player = null;
        this.container = null;
        this.isMinimized = false;
    }
    
    // Create compact player
    createPlayer() {
        // Create container
        this.container = document.createElement('div');
        this.container.className = 'cheemsub-flashcard-player';
        this.container.style.cssText = `
            position: fixed;
            ${this.getPositionStyles()}
            width: ${this.settings.width}px;
            height: ${this.settings.height + 40}px;
            background: rgba(0,0,0,0.9);
            border-radius: 12px;
            box-shadow: 0 8px 24px rgba(0,0,0,0.3);
            z-index: 999999999;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            transition: all 0.3s ease;
            backdrop-filter: blur(10px);
            border: 1px solid rgba(255,255,255,0.1);
        `;
        
        // Create header
        const header = document.createElement('div');
        header.style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 8px 12px;
            background: rgba(255,255,255,0.1);
            border-radius: 12px 12px 0 0;
            font-size: 12px;
            color: white;
            cursor: move;
        `;
        
        const title = document.createElement('span');
        title.textContent = this.videoData.metadata?.term || 'Vocabulary Video';
        title.style.cssText = `
            font-weight: 600;
            max-width: 180px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        `;
        
        const controls = document.createElement('div');
        controls.style.cssText = 'display: flex; gap: 8px;';
        
        // Minimize button
        const minimizeBtn = this.createControlButton('−', () => this.toggleMinimize());
        
        // Close button  
        const closeBtn = this.createControlButton('×', () => this.close());
        
        controls.appendChild(minimizeBtn);
        controls.appendChild(closeBtn);
        header.appendChild(title);
        header.appendChild(controls);
        
        // Create video element
        this.player = document.createElement('video');
        this.player.style.cssText = `
            width: 100%;
            height: ${this.settings.height}px;
            object-fit: cover;
            border-radius: 0 0 12px 12px;
            background: #000;
        `;
        
        this.player.muted = false;
        this.player.volume = this.settings.volume;
        this.player.playbackRate = this.settings.playbackSpeed;
        this.player.loop = this.settings.loop;
        this.player.controls = this.settings.showControls;
        
        // Load video data
        if (this.videoData.videoBlob) {
            const videoURL = URL.createObjectURL(this.videoData.videoBlob);
            this.player.src = videoURL;
        }
        
        // Add to container
        this.container.appendChild(header);
        this.container.appendChild(this.player);
        
        // Make draggable
        this.makeDraggable(header);
        
        // Add to page
        document.body.appendChild(this.container);
        
        // Auto play if enabled
        if (this.settings.autoPlay) {
            this.player.play().catch(e => console.warn('Autoplay failed:', e));
        }
        
        return this.container;
    }
    
    createControlButton(text, onClick) {
        const btn = document.createElement('button');
        btn.textContent = text;
        btn.style.cssText = `
            width: 20px;
            height: 20px;
            border: none;
            background: rgba(255,255,255,0.2);
            color: white;
            border-radius: 4px;
            cursor: pointer;
            font-size: 14px;
            font-weight: bold;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: background 0.2s;
        `;
        btn.onmouseover = () => btn.style.background = 'rgba(255,255,255,0.3)';
        btn.onmouseout = () => btn.style.background = 'rgba(255,255,255,0.2)';
        btn.onclick = onClick;
        return btn;
    }
    
    getPositionStyles() {
        const positions = {
            'top-left': 'top: 20px; left: 20px;',
            'top-right': 'top: 20px; right: 20px;',
            'bottom-left': 'bottom: 20px; left: 20px;',
            'bottom-right': 'bottom: 20px; right: 20px;'
        };
        return positions[this.settings.position] || positions['bottom-right'];
    }
    
    makeDraggable(handle) {
        let isDragging = false;
        let startX, startY, startLeft, startTop;
        
        handle.onmousedown = (e) => {
            isDragging = true;
            startX = e.clientX;
            startY = e.clientY;
            startLeft = parseInt(this.container.style.left) || 0;
            startTop = parseInt(this.container.style.top) || 0;
            
            document.onmousemove = (e) => {
                if (!isDragging) return;
                const newLeft = startLeft + (e.clientX - startX);
                const newTop = startTop + (e.clientY - startY);
                
                this.container.style.left = Math.max(0, Math.min(window.innerWidth - this.settings.width, newLeft)) + 'px';
                this.container.style.top = Math.max(0, Math.min(window.innerHeight - this.settings.height - 40, newTop)) + 'px';
                this.container.style.right = 'auto';
                this.container.style.bottom = 'auto';
            };
            
            document.onmouseup = () => {
                isDragging = false;
                document.onmousemove = null;
                document.onmouseup = null;
            };
        };
    }
    
    toggleMinimize() {
        this.isMinimized = !this.isMinimized;
        if (this.isMinimized) {
            this.player.style.display = 'none';
            this.container.style.height = '40px';
        } else {
            this.player.style.display = 'block';
            this.container.style.height = (this.settings.height + 40) + 'px';
        }
    }
    
    close() {
        if (this.player && this.player.src) {
            URL.revokeObjectURL(this.player.src);
        }
        if (this.container && this.container.parentNode) {
            this.container.parentNode.removeChild(this.container);
        }
    }
    
    // Show vocabulary info overlay
    showVocabularyInfo() {
        if (!this.videoData.metadata) return;
        
        const info = document.createElement('div');
        info.style.cssText = `
            position: absolute;
            bottom: 50px;
            left: 0;
            right: 0;
            background: rgba(0,0,0,0.8);
            color: white;
            padding: 12px;
            border-radius: 8px;
            margin: 8px;
            font-size: 13px;
            line-height: 1.4;
        `;
        
        info.innerHTML = `
            <div style="font-weight: bold; margin-bottom: 4px;">${this.videoData.metadata.term}</div>
            <div style="color: #ccc; margin-bottom: 4px;">${this.videoData.metadata.definition}</div>
            <div style="font-style: italic; color: #aaa;">"${this.videoData.metadata.example}"</div>
        `;
        
        this.container.appendChild(info);
        
        setTimeout(() => {
            if (info.parentNode) {
                info.parentNode.removeChild(info);
            }
        }, 3000);
    }
}

// Simplified cross-website video handler - uses manifest permissions
async function getCrossWebsiteVideo(noteId) {
    try {
        console.log(`[Content] Requesting cross-website video: ${noteId}`);
        
        const response = await chrome.runtime.sendMessage({
            action: 'getCrossWebsiteVideo',
            videoId: noteId
        });

        console.log(`[Content] Background response for video ${noteId}:`, response);

        if (!response || !response.success) {
            const errorMsg = response?.error || 'Background bridge không thể truy cập video';
            console.error(`[Content] Failed to get video ${noteId}:`, errorMsg);
            throw new Error(errorMsg);
        }

        console.log(`[Content] Successfully got video ${noteId} from background`);
        return { success: true, data: response };
    } catch (error) {
        console.error(`[Content] Error in getCrossWebsiteVideo:`, error);
        return { success: false, error: error.message };
    }
}

// Specialized function to embed cross-site video directly in flashcard (not floating window)
async function embedCrossSiteVideoInFlashcard(noteId, videoDiv) {
    try {
        console.log(`[Flashcard] Embedding cross-site video for noteId: ${noteId}`);
        
        // Get cross-site video data
        const videoResult = await getCrossWebsiteVideo(noteId);
        
        if (!videoResult.success) {
            console.error('[Flashcard] Failed to get cross-site video:', videoResult.error);
            return false;
        }
        
        const response = videoResult.data;
        
        // Convert base64 back to blob
        const binaryString = atob(response.videoData.videoBase64);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
        }
        const videoBlob = new Blob([bytes], { type: response.videoData.videoType });
        
        // Get display content
        const currentNote = flashcardNotes[currentFlashcardIndex];
        const displayColumn = localStorage.getItem('flashcardDisplayColumn') || 'vocabulary';
        const columns = loadColumnConfig();
        const selectedColumn = columns.find(col => col.id === displayColumn);
        const displayContent = currentNote[displayColumn] || '';
        
        // Embed cross-site video directly in flashcard (same style as local video)
        videoDiv.innerHTML = `
            <div style="width: 100%; height: 100%; display: flex; flex-direction: column; position: relative;">
                <!-- Column content display area - positioned above -->
                <div style="
                    position: absolute;
                    top: -120px;
                    left: 0;
                    right: 0;
                    text-align: center;
                    z-index: 10;
                ">
                    <div style="
                        font-family: 'Courier New', monospace;
                        color: #4CAF50;
                        font-weight: bold;
                        font-size: 18px;
                        text-shadow: 2px 2px 4px rgba(0,0,0,0.8);
                        text-align: center;
                        word-wrap: break-word;
                        max-width: 100%;
                        padding: 5px;
                    ">${displayContent || '(Trống)'}</div>
                </div>
                
                <div style="flex: 1; background: rgba(0,0,0,0.1); border-radius: 8px; overflow: hidden; position: relative;">
                    <video style="width: 100%; height: 100%; object-fit: contain; background: transparent !important; cursor: pointer;" 
                           controls 
                           preload="metadata"
                           muted
                           playsinline
                           loop
                           autoplay
                           id="flashcardCrossSiteVideo">
                    </video>
                    <div style="position: absolute; top: 8px; left: 8px; background: rgba(255, 152, 0, 0.8); color: white; padding: 4px 8px; border-radius: 4px; font-size: 12px;">
                        🌐 Cross-Site Video
                    </div>
                    <button id="flashcardAudioBtn" style="position: absolute; top: 8px; right: 8px; background: #ff9800; color: white; border: none; padding: 6px 10px; border-radius: 50%; cursor: pointer; font-size: 14px; box-shadow: 0 2px 4px rgba(0,0,0,0.3); z-index: 10;">🔊</button>
                </div>
            </div>
        `;
        
        // Set up cross-site video playback (same as local video)
        const crossSiteVideo = document.getElementById('flashcardCrossSiteVideo');
        if (crossSiteVideo && videoBlob) {
            const videoUrl = URL.createObjectURL(videoBlob);
            crossSiteVideo.src = videoUrl;
            
            crossSiteVideo.addEventListener('loadeddata', () => {
                console.log('[Flashcard] Cross-site video loaded in center');
                crossSiteVideo.play().catch(e => console.log('[Flashcard] Auto-play prevented:', e));
            });
            
            crossSiteVideo.addEventListener('error', (e) => {
                console.error('[Flashcard] Cross-site video error:', e);
            });
            
            // Cleanup URL on unload
            window.addEventListener('beforeunload', () => {
                URL.revokeObjectURL(videoUrl);
            });
        }
        
        // Add audio button functionality
        document.getElementById('flashcardAudioBtn').addEventListener('click', () => {
            if (currentNote && currentNote.audio) {
                try {
                    const audioData = typeof currentNote.audio === 'string' ? JSON.parse(currentNote.audio) : currentNote.audio;
                    playAudioFromData(audioData);
                } catch (e) {
                    console.error('Error playing audio:', e);
                }
            }
        });
        
        console.log('[Flashcard] Cross-site video successfully embedded in center');
        return true;
        
    } catch (error) {
        console.error('[Flashcard] Error embedding cross-site video:', error);
        return false;
    }
}

// Enhanced function to load and play flashcard video using background bridge
async function playFlashcardVideoWithBridge(noteId, settings = {}) {
    try {
        console.log(`[Content] playFlashcardVideoWithBridge called for noteId: ${noteId}`);
        console.log(`[Content] Settings:`, settings);
        
        // First try to load from local cache
        let videoData = await loadFromVideoCache(noteId);
        
        if (!videoData) {
            // Try to load from local storage
            const videoRecord = await loadVideoRecord(noteId);
            
            if (videoRecord) {
                // Video exists locally
                const recording = await loadRecording(videoRecord.recordingId);
                if (recording) {
                    videoData = {
                        videoBlob: recording.videoData,
                        metadata: {
                            term: videoRecord.term,
                            definition: videoRecord.definition,
                            example: videoRecord.example,
                            duration: recording.duration,
                            sourceWebsite: videoRecord.sourceWebsite
                        },
                        flashcardSettings: videoRecord.flashcardSettings
                    };
                }
            } else {
                // Video not found locally, request from background bridge
                console.log(`Requesting video ${noteId} from background bridge...`);
                
                // Use the simplified cross-website video handler
                const videoResult = await getCrossWebsiteVideo(noteId);
                
                if (videoResult.success) {
                    const response = videoResult.data;
                    
                    // Convert base64 back to blob
                    const binaryString = atob(response.videoData.videoBase64);
                    const bytes = new Uint8Array(binaryString.length);
                    for (let i = 0; i < binaryString.length; i++) {
                        bytes[i] = binaryString.charCodeAt(i);
                    }
                    const videoBlob = new Blob([bytes], { type: response.videoData.videoType });
                    
                    videoData = {
                        videoBlob: videoBlob,
                        metadata: response.videoData.metadata,
                        flashcardSettings: response.videoData.flashcardSettings
                    };
                    
                    console.log(`Successfully got video ${noteId} from ${videoData.metadata.sourceWebsite}`);
                    
                    // Show success notification
                    showNotification({
                        type: 'success', 
                        message: `Đã tải video từ ${videoData.metadata.sourceWebsite}`,
                        duration: 2000
                    });
                } else {
                    // Handle errors with clear Vietnamese messages
                    console.error('Video loading failed:', videoResult.error);
                    
                    let errorMessage = 'Video chỉ có thể xem từ website gốc.';
                    
                    if (videoResult.error.includes('not found in registry')) {
                        errorMessage = 'Video không tồn tại trong hệ thống.';
                    } else if (videoResult.error.includes('No tabs found')) {
                        errorMessage = 'Hãy mở lại trang web nơi video được tạo để xem.';
                    } else if (videoResult.error.includes('Tab') && videoResult.error.includes('đóng')) {
                        errorMessage = 'Tab website gốc đã đóng. Hãy mở lại để xem video.';
                    }
                    
                    showNotification({
                        type: 'error',
                        message: errorMessage,
                        duration: 5000
                    });
                    
                    throw new Error(`Video loading failed: ${videoResult.error}`);
                }
            }
        }
        
        if (!videoData) {
            throw new Error('Video not found in local storage or background bridge');
        }
        
        // Update access stats
        await updateVideoAccessStats(noteId);
        
        // Create and show player
        const player = new FlashcardVideoPlayer(videoData, {
            ...videoData.flashcardSettings,
            ...settings
        });
        
        player.createPlayer();
        
        // Show vocabulary info after 1 second
        setTimeout(() => player.showVocabularyInfo(), 1000);
        
        showNotification(`▶️ Phát video flashcard: ${videoData.metadata.term}`, 'success');
        
        return player;
        
    } catch (error) {
        console.error('Failed to play flashcard video with bridge:', error);
        showNotification('Không thể phát video: ' + error.message, 'error');
        return null;
    }
}

// Get all video flashcards using background bridge
async function getAllVideoFlashcardsWithBridge() {
    try {
        // Get local videos
        const localVideos = await getAllVideoFlashcards();
        
        // Get registry from background bridge
        const response = await chrome.runtime.sendMessage({
            action: 'getVideoRegistry'
        });
        
        if (response.success) {
            const registry = response.registry;
            const allVideos = [];
            
            // Combine local and registry data
            const processedIds = new Set();
            
            // Add local videos first
            for (const video of localVideos) {
                allVideos.push({
                    ...video,
                    isLocal: true,
                    crossSiteAccess: response.accessLog[video.noteId] || []
                });
                processedIds.add(video.noteId);
            }
            
            // Add videos from other websites
            for (const [videoId, metadata] of Object.entries(registry)) {
                if (!processedIds.has(videoId)) {
                    allVideos.push({
                        noteId: videoId,
                        term: metadata.term,
                        definition: metadata.definition,
                        example: metadata.example,
                        sourceWebsite: metadata.sourceWebsite,
                        createdAt: metadata.createdAt,
                        isLocal: false,
                        isFlashcardVideo: true,
                        crossSiteAccess: response.accessLog[videoId] || []
                    });
                }
            }
            
            // Sort by creation date (newest first)
            allVideos.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
            
            return allVideos;
        } else {
            // Fallback to local videos only
            return localVideos;
        }
    } catch (error) {
        console.error('Error getting video flashcards with bridge:', error);
        // Fallback to local videos
        return await getAllVideoFlashcards();
    }
}

// Get enhanced storage info including cross-site data
async function getFlashcardStorageInfoWithBridge() {
    try {
        const localInfo = await getFlashcardStorageInfo();
        
        // Get stats from background bridge
        const response = await chrome.runtime.sendMessage({
            action: 'getRegistryStats'
        });
        
        if (response.success) {
            const stats = response.stats;
            
            return {
                ...localInfo,
                crossSite: {
                    totalVideosAcrossSites: stats.totalVideos,
                    websitesWithVideos: stats.websites,
                    totalCrossSiteAccesses: stats.totalAccesses,
                    recentVideosAcrossSites: stats.recentVideos
                }
            };
        } else {
            return localInfo;
        }
    } catch (error) {
        console.error('Error getting enhanced storage info:', error);
        return await getFlashcardStorageInfo();
    }
}

// Load video from cross-website cache
async function loadFromVideoCache(videoId) {
    if (!videoStorageDB) await initVideoStorage();
    
    return new Promise((resolve, reject) => {
        const transaction = videoStorageDB.transaction(['videoCache'], 'readonly');
        const store = transaction.objectStore('videoCache');
        const request = store.get(videoId);
        
        request.onsuccess = () => {
            const result = request.result;
            if (result) {
                // Update last accessed time
                result.lastAccessed = new Date();
                const updateTransaction = videoStorageDB.transaction(['videoCache'], 'readwrite');
                const updateStore = updateTransaction.objectStore('videoCache');
                updateStore.put(result);
            }
            resolve(result);
        };
        request.onerror = () => reject(request.error);
    });
}

// Update video access statistics
async function updateVideoAccessStats(noteId) {
    try {
        const videoRecord = await loadVideoRecord(noteId);
        if (videoRecord) {
            videoRecord.accessCount = (videoRecord.accessCount || 0) + 1;
            videoRecord.lastAccessed = new Date();
            await saveVideoRecord(videoRecord);
        }
    } catch (error) {
        console.warn('Failed to update access stats:', error);
    }
}

// Start recording video segment with flashcard optimization
async function startVideoRecording(startTime, endTime, noteId = null, quality = 'flashcard') {
    try {
        const video = document.querySelector('video');
        if (!video) throw new Error('Không tìm thấy video element');
        
        if (!canRecordVideo()) throw new Error('Browser không hỗ trợ ghi video');

        // Logging for debugging and optimization
        const recordingLog = {
            seekedTime: null,
            firstFrameTime: null,
            recorderStartTime: null,
            stopRequestedTime: null,
            blobSize: null
        };
        
        // Prepare preset & try reuse prewarmed canvas/stream
        const preset = QUALITY_PRESETS[quality];
        let usedPrewarm = false;
        let canvas, ctx, stream;
        const pre = getPrewarmForRecording(video, preset);
        if (pre && pre.canvas && pre.stream) {
            // Reuse prewarmed resources and pause its draw loop
            usedPrewarm = true;
            pausePrewarm();
            canvas = pre.canvas; ctx = pre.ctx; stream = pre.stream;
        } else {
            // Create fresh canvas and stream
            const created = createRecordingCanvas(video);
            canvas = created.canvas; ctx = created.ctx;
            stream = canvas.captureStream(preset.fps);
        }
        recordingCanvas = canvas;
        // Ensure canvas matches preset
        if (canvas.width !== preset.width || canvas.height !== preset.height) {
            canvas.width = preset.width; canvas.height = preset.height;
        }
        
        // Initialize canvas with a black frame to ensure stream is ready
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        
        // Add audio from video if available
        try {
            const hasAudio = stream.getAudioTracks && stream.getAudioTracks().length > 0;
            if (!hasAudio) {
                const videoStream = video.captureStream?.();
                const audioTracks = videoStream ? (videoStream.getAudioTracks() || []) : [];
                if (audioTracks.length > 0) {
                    stream.addTrack(audioTracks[0]);
                }
            }
        } catch (audioError) {
            console.warn('Could not capture audio:', audioError);
        }
        
    // Choose preferred mime (prefer MP4 for AnkiMobile)
    const preferredMime = detectPreferredRecordingMime();
    const chosenMime = preferredMime || 'video/webm;codecs=vp9';
    const options = { 
        mimeType: chosenMime, 
        videoBitsPerSecond: preset.bitrate,
        audioBitsPerSecond: 128000 // Stable audio bitrate
    };
    currentRecorder = new MediaRecorder(stream, options);
        const recordedChunks = [];
        
        // Add error handling for recorder
        currentRecorder.onerror = (event) => {
            console.error('MediaRecorder error:', event.error);
            showNotification('Lỗi khi ghi video!', 'error');
        };
        
        // Configure data collection interval for smoother recording
        currentRecorder.ondataavailable = (event) => {
            if (event.data.size > 0) {
                recordedChunks.push(event.data);
            }
        };
        
        currentRecorder.onstop = async () => {
            // Determine initial blob type
            const rawType = chosenMime.startsWith('video/mp4') ? 'video/mp4' : 'video/webm';
            let blob = new Blob(recordedChunks, { type: rawType });
            
            // Log blob size and recording details
            recordingLog.blobSize = blob.size;
            console.debug('[Recorder] Recording complete', {
                blobSize: (blob.size / 1024).toFixed(1) + 'KB',
                mimeType: blob.type,
                startTime: startTime.toFixed(3),
                endTime: endTime.toFixed(3), 
                seekedTime: recordingLog.seekedTime?.toFixed(3),
                firstFrameTime: recordingLog.firstFrameTime?.toFixed(3),
                recordingDuration: recordingLog.recorderStartTime && recordingLog.stopRequestedTime ? 
                    ((recordingLog.stopRequestedTime - recordingLog.recorderStartTime) / 1000).toFixed(2) + 's' : 'unknown'
            });
            
            let converted = false;
            if (rawType === 'video/webm') {
                showNotification('Chuyển đổi WebM -> MP4...', 'info');
                const mp4Blob = await transcodeWebMToMp4(blob);
                if (mp4Blob) {
                    blob = mp4Blob;
                    converted = true;
                    console.debug('[Recorder] Converted to MP4', { 
                        originalSize: (blob.size / 1024).toFixed(1) + 'KB',
                        convertedSize: (mp4Blob.size / 1024).toFixed(1) + 'KB' 
                    });
                } else {
                    showNotification('Không thể convert, giữ nguyên WebM', 'warning');
                }
            }
            // Save to IndexedDB (store what we ended with)
            try {
                const recordingId = await saveRecording(blob, {
                    startTime,
                    endTime,
                    noteId,
                    quality
                });
                console.log('Video recording saved:', recordingId, 'type:', blob.type, 'converted:', converted);
                showNotification(converted ? 'Đã ghi & convert MP4!' : 'Đã lưu video!', 'success');
                window.currentRecordingId = recordingId;
                if (window.setCurrentRecordingId) window.setCurrentRecordingId(recordingId);
                if (noteId) await updateVideoButtonForNote(noteId);
            } catch (error) {
                console.error('Failed to save recording:', error);
                showNotification('Lỗi khi lưu video!', 'error');
            }
            currentRecorder = null;
            const shouldResumePrewarm = usedPrewarm && video && !video.paused && !document.hidden;
            recordingCanvas = null;
            if (recordingInterval) { cancelAnimationFrame(recordingInterval); recordingInterval = null; }
            // Resume prewarm if we borrowed it
            if (shouldResumePrewarm) {
                try { resumePrewarm(); } catch(_){}
            }
        };
        
        // Seek to start time and begin recording
        const originalTime = video.currentTime;
        
        // Only seek if we're not already at the target time
        if (Math.abs(video.currentTime - startTime) > 0.1) {
            video.currentTime = startTime;
            await new Promise(resolve => {
                const handler = () => {
                    // Log the actual time after seeking for debugging
                    recordingLog.seekedTime = video.currentTime;
                    console.debug('[Recorder] Seeked to', video.currentTime.toFixed(3), 'target was', startTime);
                    video.removeEventListener('seeked', handler);
                    resolve();
                };
                video.addEventListener('seeked', handler);
                
                // Fallback timeout in case seek doesn't fire
                setTimeout(() => {
                    recordingLog.seekedTime = video.currentTime;
                    console.debug('[Recorder] Seek timeout, current time:', video.currentTime.toFixed(3));
                    video.removeEventListener('seeked', handler);
                    resolve();
                }, 500);
            });
        } else {
            recordingLog.seekedTime = video.currentTime;
            console.debug('[Recorder] Already at target time:', video.currentTime.toFixed(3));
        }
        
        // Ensure video is playing smoothly
        if (video.paused) {
            await video.play();
        }
        
        // Add warmup period to let video stabilize after seeking
        // Pre-fill canvas with current frame before starting recorder
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        
        // Wait for video to stabilize and ensure smooth playback (critical for smooth recording)
        await new Promise(resolve => {
            let stabilityCheckCount = 0;
            let lastFrameTime = null;
            
            const checkStability = () => {
                if (!video.paused && video.readyState >= 3) {
                    // Check if video time is advancing smoothly
                    const currentVideoTime = video.currentTime;
                    if (lastFrameTime !== null && Math.abs(currentVideoTime - lastFrameTime) < 0.001) {
                        // Video time not advancing, still stabilizing
                        setTimeout(checkStability, 30);
                        return;
                    }
                    
                    lastFrameTime = currentVideoTime;
                    stabilityCheckCount++;
                    
                    if (stabilityCheckCount >= 5) { // Increased stability checks
                        resolve();
                        return;
                    }
                }
                setTimeout(checkStability, 30);
            };
            checkStability();
        });
        
        // Set up canvas drawing loop BEFORE starting MediaRecorder to avoid frozen initial segment
        // Prefer requestVideoFrameCallback to detect the first real video frame. Fallback to rAF+frameCount.
        let lastDrawTime = 0; // Initialize for timing
        const targetInterval = 1000 / preset.fps;
        let frameCount = 0;
        let recorderStarted = false;
        const recorderStartDeadlineMs = 800; // Extended safety to force start if no frames
        const loopStartPerf = performance.now();
        let firstFrameReceived = false;

        function tryStartRecorder(elapsed) {
            if (recorderStarted) return;
            // Make sure we have a real frame drawn before starting recorder
            const videoAdvancing = (frameCount > 0 && !video.paused && video.currentTime >= startTime) || firstFrameReceived;
            const timedOut = elapsed > recorderStartDeadlineMs;
            
            if (videoAdvancing || timedOut) {
                try {
                    // Log first frame time before starting recorder
                    if (!recordingLog.firstFrameTime) {
                        recordingLog.firstFrameTime = video.currentTime;
                    }
                    recordingLog.recorderStartTime = performance.now();
                    
                    // Use timeslice for better data chunking
                    currentRecorder.start(100); // chunk every 100ms
                    recorderStarted = true;
                    console.debug('[Recorder] Started (after frame or timeout)', { 
                        frameCount, 
                        firstFrameReceived, 
                        elapsed,
                        videoTime: video.currentTime.toFixed(3),
                        seekedTime: recordingLog.seekedTime
                    });
                } catch (err) {
                    console.warn('Delayed recorder start failed, trying without timeslice:', err);
                    try { 
                        currentRecorder.start(); 
                        recorderStarted = true; 
                    } catch (e) { 
                        console.error('Fallback start failed', e); 
                    }
                }
            }
        }

        // Draw function used by rAF fallback
        function drawFrame(currentTime) {
            if (!currentRecorder) return; // recorder could have been stopped

            if (!lastDrawTime || (currentTime - lastDrawTime) >= targetInterval) {
                try { ctx.drawImage(video, 0, 0, canvas.width, canvas.height); } catch (e) { /*ignore*/ }
                lastDrawTime = currentTime;
                frameCount++;
                if (!firstFrameReceived) firstFrameReceived = true;
            }

            const elapsed = currentTime - loopStartPerf;
            tryStartRecorder(elapsed);

            if (currentRecorder && currentRecorder.state === 'recording') {
                if (frameCount < 5) console.debug('[Recorder] Early frame', { frameCount, videoTime: video.currentTime.toFixed(3) });
            }

            recordingInterval = requestAnimationFrame(drawFrame);
        }

        // If browser supports requestVideoFrameCallback, use it to draw first frames and detect real frame presentation
        if (typeof video.requestVideoFrameCallback === 'function') {
            // Track when frames are actually presented
            let framesPresentedCount = 0;
            
            const rvfcLoop = (now, metadata) => {
                // metadata.presentedTime provides the time at which the frame was presented
                // and metadata.width/height provide actual dimensions of the presented frame
                const hasRealFrame = metadata && (metadata.presentedTime > 0 || 
                                    (metadata.width > 0 && metadata.height > 0));
                                    
                if (hasRealFrame && !firstFrameReceived) {
                    console.debug('[Recorder] First real video frame detected via rvfc', {
                        presentedTime: metadata.presentedTime?.toFixed(3),
                        videoTime: video.currentTime.toFixed(3),
                        dimensions: `${metadata.width}x${metadata.height}`,
                        mediaTime: metadata.mediaTime?.toFixed(3) || 'n/a'
                    });
                    firstFrameReceived = true;
                }
                
                try {
                    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                    frameCount++;
                    framesPresentedCount++;
                    
                    if (framesPresentedCount === 1) {
                        // First frame received through rvfc
                        recordingLog.firstFrameTime = video.currentTime;
                    }
                } catch (e) { 
                    /* ignore drawing errors */ 
                    console.debug('[Recorder] Draw error in rvfc', e.message);
                }

                const elapsed = performance.now() - loopStartPerf;
                tryStartRecorder(elapsed);

                // Continue drawing via rAF for stable capture after recorder is started
                if (!recordingInterval && recorderStarted) {
                    recordingInterval = requestAnimationFrame(drawFrame);
                }

                // Keep receiving rvfc callbacks until we've seen at least 3 real frames
                // This helps ensure we're properly tracking the video and not just the first frame
                if (!recorderStarted || framesPresentedCount < 3) {
                    try {
                        video.requestVideoFrameCallback(rvfcLoop);
                    } catch (e) {
                        // fallback to rAF loop
                        console.debug('[Recorder] requestVideoFrameCallback failed, using rAF fallback');
                        if (!recordingInterval) recordingInterval = requestAnimationFrame(drawFrame);
                    }
                } else if (!recordingInterval) {
                    // Transition to rAF loop
                    recordingInterval = requestAnimationFrame(drawFrame);
                }
            };

            try {
                video.requestVideoFrameCallback(rvfcLoop);
            } catch (e) {
                console.debug('[Recorder] Initial requestVideoFrameCallback failed, using rAF fallback:', e.message);
                // if rvfc scheduling fails, start rAF fallback
                recordingInterval = requestAnimationFrame(drawFrame);
            }
        } else {
            // Fallback: use rAF-based draw loop and count frames
            recordingInterval = requestAnimationFrame(drawFrame);
        }
        
        // Stop recording precisely using requestVideoFrameCallback when available.
        // This avoids long fallbacks and polling which caused 1-3s overshoot.
        const safeStopNow = () => {
            if (!currentRecorder) return;
            try {
                recordingLog.stopRequestedTime = performance.now();
                // Ask recorder to flush pending data immediately before stopping
                if (typeof currentRecorder.requestData === 'function') {
                    try { currentRecorder.requestData(); } catch (e) { /* ignore */ }
                }
                currentRecorder.stop();
            } catch (e) { console.warn('[Recorder] safeStopNow failed', e); }
            try { video.pause(); } catch (e) { /* ignore */ }
            // Clear any lingering timeout reference
            if (currentRecorder && currentRecorder.stopTimeout) {
                clearTimeout(currentRecorder.stopTimeout);
                currentRecorder.stopTimeout = null;
            }
            if (currentRecorder && currentRecorder.timeUpdateHandler) {
                try { video.removeEventListener('timeupdate', currentRecorder.timeUpdateHandler); } catch (e) {}
                currentRecorder.timeUpdateHandler = null;
            }
        };

        if (typeof video.requestVideoFrameCallback === 'function') {
            const endDetector = (_now, metadata) => {
                // metadata.mediaTime is the media timestamp for the presented frame
                const mediaTime = metadata && typeof metadata.mediaTime === 'number' ? metadata.mediaTime : video.currentTime;
                // Use a tiny epsilon to avoid missing last frame due to timing quirks
                const EPS = 0.02; // 20ms
                if (mediaTime >= (endTime - EPS)) {
                    safeStopNow();
                } else {
                    try { video.requestVideoFrameCallback(endDetector); } catch (e) { /* fallback below */ }
                }
            };
            try { video.requestVideoFrameCallback(endDetector); } catch (e) { /* fallthrough to timeupdate */ }
        }

        // Timeupdate fallback (lightweight): stop when currentTime >= endTime
        const tvHandler = () => {
            if (!currentRecorder || currentRecorder.state !== 'recording') { video.removeEventListener('timeupdate', tvHandler); return; }
            if (video.currentTime >= endTime) safeStopNow();
        };
        video.addEventListener('timeupdate', tvHandler);

        // Short safety timeout in case callbacks fail (avoid long 1s+ fallback)
        const durationMs = (typeof endTime === 'number' && typeof startTime === 'number') ? Math.max(0, (endTime - startTime) * 1000) : null;
        if (durationMs !== null) {
            const safetyTimeout = setTimeout(() => {
                if (currentRecorder && currentRecorder.state === 'recording') {
                    console.debug('[Recorder] Safety timeout stopping recording');
                    safeStopNow();
                }
            }, durationMs + 300); // 300ms small safety window
            currentRecorder.stopTimeout = safetyTimeout;
            currentRecorder.timeUpdateHandler = tvHandler;
        } else {
            currentRecorder.timeUpdateHandler = tvHandler;
        }

        console.log(`Started recording: ${startTime}s - ${endTime}s (${(typeof startTime==='number'&&typeof endTime==='number')?((endTime-startTime).toFixed(3)+'s'):'unknown'})`);
        return true;
        
    } catch (error) {
        console.error('Video recording failed:', error);
        showNotification('Không thể ghi video: ' + error.message, 'error');
        return false;
    }
}

// Stop current recording
function stopVideoRecording() {
    const video = document.querySelector('video');
    
    if (currentRecorder) {
        if (currentRecorder.state === 'recording') {
            currentRecorder.stop();
        }
        
        // Clear timeout if exists
        if (currentRecorder.stopTimeout) {
            clearTimeout(currentRecorder.stopTimeout);
        }
        
        // Remove timeupdate listener if exists
        if (currentRecorder.timeUpdateHandler && video) {
            video.removeEventListener('timeupdate', currentRecorder.timeUpdateHandler);
        }
    }
    
    if (recordingInterval) {
        cancelAnimationFrame(recordingInterval);
        recordingInterval = null;
    }
}

// Play recorded video
async function playRecordedVideo(recordingId) {
    try {
        const recording = await loadRecording(recordingId);
        if (!recording) throw new Error('Recording not found');
        
        // Create video element for playback
        const videoPlayer = document.createElement('video');
        videoPlayer.controls = true;
        videoPlayer.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            z-index: 999999999;
            max-width: 90vw;
            max-height: 90vh;
            background: black;
            border-radius: 8px;
            box-shadow: 0 4px 20px rgba(0,0,0,0.5);
        `;
        
        // Create blob URL for video
        const videoBlob = recording.videoData;
        const videoURL = URL.createObjectURL(videoBlob);
        videoPlayer.src = videoURL;
        
        // Create overlay and close button
        const overlay = document.createElement('div');
        overlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0,0,0,0.8);
            z-index: 999999998;
            display: flex;
            align-items: center;
            justify-content: center;
        `;
        
        const closeBtn = document.createElement('button');
        closeBtn.textContent = '✕';
        closeBtn.style.cssText = `
            position: absolute;
            top: 20px;
            right: 20px;
            background: rgba(255,255,255,0.9);
            border: none;
            border-radius: 50%;
            width: 40px;
            height: 40px;
            font-size: 20px;
            cursor: pointer;
            z-index: 1000000000;
        `;
        
        closeBtn.onclick = () => {
            document.body.removeChild(overlay);
            URL.revokeObjectURL(videoURL);
        };
        
        overlay.appendChild(videoPlayer);
        overlay.appendChild(closeBtn);
        document.body.appendChild(overlay);
        
        // Close on overlay click
        overlay.onclick = (e) => {
            if (e.target === overlay) {
                closeBtn.click();
            }
        };
        
    } catch (error) {
        console.error('Failed to play recorded video:', error);
        showNotification('Không thể phát video!', 'error');
    }
}

// Initialize recording system
initRecordingsDB().catch(console.error);

// Debug function to log image loading issues
function debugImageLoading() {
    console.log('=== Cheemsubs Image Debug Info ===');
    console.log('Image cache size:', imageCache.size);
    console.log('Cached images:', [...imageCache.keys()]);
    
    const allImages = document.querySelectorAll('img');
    const brokenImages = [];
    allImages.forEach((img, index) => {
        if (img.src && (img.src.includes('PLACEHOLDER_') || img.src === '' || img.naturalWidth === 0)) {
            brokenImages.push({
                index,
                src: img.src,
                parent: img.parentElement?.id || img.parentElement?.className || 'unknown',
                naturalWidth: img.naturalWidth,
                naturalHeight: img.naturalHeight
            });
        }
    });
    
    if (brokenImages.length > 0) {
        console.log('Found broken images:', brokenImages);
    } else {
        console.log('All images appear to be loaded correctly');
    }
}

// Run image fixing every 3 seconds to catch any missed images
setInterval(() => {
    fixButtonImages();
}, 3000);

// Debug image loading every 10 seconds
setInterval(debugImageLoading, 10000);

// Global click debouncer to prevent rapid clicks from breaking image loading
const clickTimers = new Map();
const DEBOUNCE_DELAY = 150; // milliseconds

function debounceClick(elementId, callback, delay = DEBOUNCE_DELAY) {
    return function(event) {
        clearTimeout(clickTimers.get(elementId));
        clickTimers.set(elementId, setTimeout(() => {
            callback.call(this, event);
        }, delay));
    };
}

// Optimized button creation with better event handling
function createOptimizedButton(element, clickHandler) {
    // Add visual feedback
    element.style.transition = 'all 0.1s ease';
    
    // Prevent double-clicks and rapid clicking
    let isProcessing = false;
    
    const handleClick = function(e) {
        e.preventDefault();
        e.stopPropagation();
        
        if (isProcessing) return;
        isProcessing = true;
        
        // Visual feedback
        this.style.transform = 'scale(0.95)';
        this.style.opacity = '0.7';
        
        // Execute click handler with debouncing
        setTimeout(() => {
            clickHandler.call(this, e);
            // Reset visual state
            this.style.transform = 'scale(1)';
            this.style.opacity = '1';
            isProcessing = false;
        }, 50);
    };
    
    element.addEventListener('click', handleClick, { passive: false });
    return element;
}

// Function to fix image loading for any button with placeholder or broken images
function fixButtonImages(container = document) {
    // Fix all images that might have placeholder or broken src
    const images = container.querySelectorAll('img');
    images.forEach(img => {
        const src = img.src || img.getAttribute('src') || '';
        
        // Check if image needs fixing - look for missing extension URLs, placeholders, or empty src
        const needsFix = src.includes('PLACEHOLDER_') || 
                        src === '' || 
                        (!src.includes('chrome-extension://') && !src.startsWith('data:') && !src.startsWith('http')) ||
                        src.includes('undefined');
        
        if (needsFix) {
            const parent = img.parentElement;
            let fixed = false;
            
            // Check if image has close-icon class
            if (img.classList.contains('close-icon')) {
                img.src = getCachedImageURL('stickers/close.png');
                fixed = true;
            }
            
            // Try to determine correct image based on button ID
            if (!fixed && parent && parent.id) {
                switch(parent.id) {
                    case 'flashcardListBtn':
                        img.src = getCachedImageURL('stickers/list.png');
                        fixed = true;
                        break;
                    case 'prevFlashcard':
                        img.src = getCachedImageURL('stickers/previous card.png');
                        fixed = true;
                        break;
                    case 'nextFlashcard':
                        img.src = getCachedImageURL('stickers/next card.png');
                        fixed = true;
                        break;
                    case 'editModeToggle':
                        img.src = getCachedImageURL('stickers/edit.png');
                        fixed = true;
                        break;
                    case 'closeFlashcard':
                        img.src = getCachedImageURL('stickers/close.png');
                        fixed = true;
                        break;
                    case 'closeNoteBtn':
                        img.src = getCachedImageURL('stickers/close.png');
                        fixed = true;
                        break;
                    case 'closeShortcutPanel':
                        img.src = getCachedImageURL('stickers/close.png');
                        fixed = true;
                        break;
                    case 'closeCachePanel':
                        img.src = getCachedImageURL('stickers/close.png');
                        fixed = true;
                        break;
                }
            }
            
            // Fix based on placeholder text or parent class/text content
            if (!fixed) {
                if (src.includes('PLACEHOLDER_LIST') || (parent && parent.textContent.includes('list'))) {
                    img.src = getCachedImageURL('stickers/list.png');
                } else if (src.includes('PLACEHOLDER_PREV') || (parent && parent.textContent.includes('previous'))) {
                    img.src = getCachedImageURL('stickers/previous card.png');
                } else if (src.includes('PLACEHOLDER_NEXT') || (parent && parent.textContent.includes('next'))) {
                    img.src = getCachedImageURL('stickers/next card.png');
                } else if (src.includes('PLACEHOLDER_EDIT') || (parent && parent.textContent.includes('edit'))) {
                    img.src = getCachedImageURL('stickers/edit.png');
                } else if (src.includes('PLACEHOLDER_CLOSE') || (parent && (parent.textContent.includes('close') || parent.textContent.includes('Close') || parent.textContent.includes('✕')))) {
                    img.src = getCachedImageURL('stickers/close.png');
                }
            }
            
            // Add error handling to retry image loading
            img.onerror = function() {
                setTimeout(() => {
                    // Check for close-icon class first
                    if (this.classList.contains('close-icon')) {
                        this.src = getCachedImageURL('stickers/close.png');
                        return;
                    }
                    
                    if (parent && parent.id) {
                        switch(parent.id) {
                            case 'flashcardListBtn':
                                this.src = getCachedImageURL('stickers/list.png');
                                break;
                            case 'prevFlashcard':
                                this.src = getCachedImageURL('stickers/previous card.png');
                                break;
                            case 'nextFlashcard':
                                this.src = getCachedImageURL('stickers/next card.png');
                                break;
                            case 'editModeToggle':
                                this.src = getCachedImageURL('stickers/edit.png');
                                break;
                            case 'closeFlashcard':
                                this.src = getCachedImageURL('stickers/close.png');
                                break;
                            case 'closeNoteBtn':
                                this.src = getCachedImageURL('stickers/close.png');
                                break;
                            case 'closeShortcutPanel':
                                this.src = getCachedImageURL('stickers/close.png');
                                break;
                            case 'closeCachePanel':
                                this.src = getCachedImageURL('stickers/close.png');
                                break;
                        }
                    }
                }, 100);
            };
        }
    });
}

// Helper functions for text selection without ruby elements
function selectTextWithoutRuby(element) {
    const selection = window.getSelection();
    const range = document.createRange();
    
    // Create a temporary element to extract text without ruby
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = element.innerHTML;
    
    // Remove all ruby elements
    const rubyElements = tempDiv.querySelectorAll('ruby, rt, rp');
    rubyElements.forEach(ruby => {
        if (ruby.tagName === 'RUBY') {
            // Keep only the base text (rb or direct text content)
            const baseText = ruby.querySelector('rb') || ruby.firstChild;
            if (baseText) {
                ruby.parentNode.replaceChild(document.createTextNode(baseText.textContent), ruby);
            } else {
                ruby.remove();
            }
        } else {
            ruby.remove();
        }
    });
    
    // Select the cleaned text
    range.selectNodeContents(tempDiv);
    selection.removeAllRanges();
    selection.addRange(range);
}

function copyTextWithoutRuby(element) {
    // Chỉ copy base text, bỏ hoàn toàn ruby
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = element.innerHTML;
    
    // Remove all ruby elements completely
    const rubyElements = tempDiv.querySelectorAll('ruby, rt, rp');
    rubyElements.forEach(ruby => {
        if (ruby.tagName === 'RUBY') {
            const baseText = ruby.querySelector('rb') || ruby.firstChild;
            if (baseText) {
                ruby.parentNode.replaceChild(document.createTextNode(baseText.textContent), ruby);
            } else {
                ruby.remove();
            }
        } else {
            ruby.remove();
        }
    });
    
    const textToCopy = tempDiv.textContent || tempDiv.innerText;
    navigator.clipboard.writeText(textToCopy).then(() => {
        console.log('Text copied without ruby:', textToCopy);
    }).catch(err => {
        console.error('Failed to copy text:', err);
    });
}

function copyOnlyRuby(element) {
    // Chỉ copy ruby pronunciation
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = element.innerHTML;
    
    const rubyElements = tempDiv.querySelectorAll('ruby rt');
    let rubyText = '';
    
    rubyElements.forEach(rt => {
        if (rt.textContent.trim()) {
            rubyText += rt.textContent + ' ';
        }
    });
    
    navigator.clipboard.writeText(rubyText.trim()).then(() => {
        console.log('Ruby text copied:', rubyText.trim());
    }).catch(err => {
        console.error('Failed to copy ruby text:', err);
    });
}

// Bookmark management functions
function saveBookmarkToStorage(bookmarks) {
    localStorage.setItem('cheemsub_bookmarks', JSON.stringify(bookmarks));
}

function loadBookmarksFromStorage() {
    try {
        const bookmarksData = localStorage.getItem('cheemsub_bookmarks');
        return bookmarksData ? JSON.parse(bookmarksData) : [];
    } catch (e) {
        console.error('Failed to load bookmarks:', e);
        return [];
    }
}

function saveCurrentSubtitleBookmark(subtitle, timestamp, offset) {
    const bookmarks = loadBookmarksFromStorage();
    
    // Create new bookmark with fixed timestamp and offset
    const bookmark = {
        id: 'bm_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
        text: subtitle,
        htmlContent: subtitle, // Lưu HTML gốc để giữ định dạng màu sắc và ruby
        timestamp: timestamp,
        offset: offset,
        videoUrl: window.location.href,
        videoTitle: document.title,
        createdAt: new Date().toISOString()
    };
    
    bookmarks.push(bookmark);
    saveBookmarkToStorage(bookmarks);
    
    // Show success notification
    showBookmarkNotification('Bookmark saved!');
    
    return bookmark;
}

function deleteBookmark(bookmarkId) {
    const bookmarks = loadBookmarksFromStorage();
    const updatedBookmarks = bookmarks.filter(b => b.id !== bookmarkId);
    saveBookmarkToStorage(updatedBookmarks);
}

// Export bookmarks to JSON file
function exportBookmarksToJSON() {
    const bookmarks = loadBookmarksFromStorage();
    const currentUrl = window.location.href;
    
    // Filter bookmarks for current video
    const videoBookmarks = bookmarks.filter(b => {
        // Compare URLs, ignoring query parameters
        const bookmarkBaseUrl = b.videoUrl.split('?')[0].split('#')[0];
        const currentBaseUrl = currentUrl.split('?')[0].split('#')[0];
        return bookmarkBaseUrl === currentBaseUrl;
    });
    
    if (videoBookmarks.length === 0) {
        showNotification('No bookmarks to export', 'warning');
        return;
    }
    
    // Create filename based on current URL
    const urlParts = window.location.pathname.split('/');
    const hostname = window.location.hostname;
    const filename = `${hostname}_bookmarks_${urlParts[urlParts.length - 1] || 'video'}.json`;
    
    // Create JSON file and trigger download
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(videoBookmarks, null, 2));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", filename);
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
    
    showNotification(`Exported ${videoBookmarks.length} bookmarks successfully`, 'success');
}

// Import bookmarks from JSON file
// Helper function to convert subtitles format to bookmark format
function convertSubtitleToBookmarkFormat(subtitleData) {
    if (!Array.isArray(subtitleData) || subtitleData.length === 0) {
        throw new Error('Invalid subtitle data');
    }
    
    // Check if it's already in bookmark format
    if ('timestamp' in subtitleData[0]) {
        return subtitleData; // Already in bookmark format
    }
    
    // Check if it has the required subtitle fields for subtitle format
    const isSubtitleFormat = 'start' in subtitleData[0] && 'text' in subtitleData[0];
    if (isSubtitleFormat) {
        console.log('Detected subtitle format, converting to bookmark format');
        // Convert to bookmark format
        return subtitleData.map(sub => {
            return {
                timestamp: sub.start,
                text: sub.text,
                offset: sub.offset || 0
            };
        });
    }
    
    throw new Error('Unrecognized format: JSON must contain either timestamp or start/text fields');
}

function importBookmarksFromJSON() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    
    input.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        
        try {
            const text = await file.text();
            let importedBookmarks;
            
            try {
                importedBookmarks = JSON.parse(text);
            } catch (parseError) {
                console.error('JSON parse error:', parseError);
                throw new Error('Invalid JSON format: ' + parseError.message);
            }
            
            // Validate the format
            if (!Array.isArray(importedBookmarks) || importedBookmarks.length === 0) {
                throw new Error('Invalid bookmark data format: expected non-empty array');
            }
            
            console.log('Parsed JSON data:', importedBookmarks[0]);
            
            // Log the detected format for debugging
            if ('timestamp' in importedBookmarks[0]) {
                console.log('Detected bookmark format');
            } else if ('start' in importedBookmarks[0] && 'text' in importedBookmarks[0]) {
                console.log('Detected subtitle format with fields:', Object.keys(importedBookmarks[0]).join(', '));
            } else {
                console.log('Unknown format with fields:', Object.keys(importedBookmarks[0]).join(', '));
            }

            // Try to convert subtitle format to bookmark format if needed
            try {
                importedBookmarks = convertSubtitleToBookmarkFormat(importedBookmarks);
            } catch (conversionError) {
                console.error('Conversion error:', conversionError);
                throw new Error('Failed to process the file: ' + conversionError.message);
            }
            
            // Validate the converted data
            const firstBookmark = importedBookmarks[0];
            if (!('text' in firstBookmark)) {
                throw new Error('Invalid format: missing text field');
            }
            
            // Load existing bookmarks and merge
            const existingBookmarks = loadBookmarksFromStorage();
            
            // Add imported bookmarks with new IDs to avoid conflicts
            let importCount = 0;
            importedBookmarks.forEach(bookmark => {
                // Generate new ID to avoid conflicts
                const newId = 'bm_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
                
                // Ensure we have timestamp and offset
                let timestamp = bookmark.timestamp;
                let offset = bookmark.offset || 0;
                
                // Ensure videoUrl and videoTitle are set correctly
                const enrichedBookmark = {
                    ...bookmark,
                    id: newId,
                    timestamp: timestamp,
                    offset: offset,
                    videoUrl: bookmark.videoUrl || window.location.href,
                    videoTitle: bookmark.videoTitle || document.title,
                    createdAt: bookmark.createdAt || new Date().toISOString()
                };
                
                existingBookmarks.push(enrichedBookmark);
                importCount++;
            });
            
            // Save the merged bookmarks
            saveBookmarkToStorage(existingBookmarks);
            
            // Refresh the bookmarks panel
            const panel = document.getElementById('cheemsub-bookmarks-panel');
            if (panel) {
                renderBookmarksList(panel, window.cheemsubVideoElement);
            }
            
            // Show success notification
            showNotification(`Successfully imported ${importCount} bookmarks`, 'success');
        } catch (error) {
            console.error('Error importing bookmarks:', error);
            
            // Show error notification
            showNotification('Failed to import bookmarks: ' + error.message, 'error');
        }
    };
    
    input.click();
}

// Persist the clicked selection in the Bookmark list across renders
let bookmarkSelectedId = null;

function showBookmarksList(videoElement, subsArray) {
    // If panel already exists, just toggle visibility
    let bookmarksPanel = document.getElementById('cheemsub-bookmarks-panel');
    
    if (bookmarksPanel) {
        if (bookmarksPanel.style.visibility === 'visible') {
            bookmarksPanel.style.visibility = 'hidden';
            bookmarksPanel.style.opacity = '0';
            return;
        } else {
            bookmarksPanel.style.visibility = 'visible';
            bookmarksPanel.style.opacity = '1';
            renderBookmarksList(bookmarksPanel, videoElement);
            return;
        }
    }
    
    // Ensure selection highlight CSS exists (in case subtitles UI hasn't injected it yet)
    if (!document.getElementById('cheemsubs-subtitle-active-style')) {
        const style = document.createElement('style');
        style.id = 'cheemsubs-subtitle-active-style';
        style.textContent = `
            .cheemsubs-sub-selected {
                background: rgba(76, 175, 80, 0.22) !important;
                border-color: rgba(76, 175, 80, 0.6) !important;
                box-shadow: 0 0 0 2px rgba(76,175,80,0.18);
            }
            /* Hỗ trợ định dạng ruby trong bookmark panel */
            #cheemsub-bookmarks-content ruby {
                position: relative;
                display: inline-flex;
                flex-direction: column;
                align-items: center;
                margin: 0 1px;
                text-align: center;
                line-height: 1.2;
            }
            #cheemsub-bookmarks-content rt {
                font-size: 10px;
                line-height: 1;
                text-align: center;
                color: inherit !important; /* Đảm bảo kế thừa màu từ từng cụm từ thay vì dùng màu cố định */
                opacity: 0.9; /* Tăng độ đậm để dễ nhìn hơn */
                user-select: none;
            }
            #cheemsub-bookmarks-content span[style*="color"] {
                display: inline-block;
            }
            #cheemsub-bookmarks-content .subtitle-container {
                font-family: inherit;
                line-height: 1.4;
            }
            #cheemsub-bookmarks-content .subtitle-container * {
                font-family: inherit;
            }
            /* Đảm bảo ruby và các thẻ con khác giữ màu gốc */
            #cheemsub-bookmarks-content .subtitle-container ruby * {
                color: inherit !important;
            }
            /* Đảm bảo các thẻ span có màu giữ nguyên màu */
            #cheemsub-bookmarks-content .subtitle-container span[style*="color"] ruby,
            #cheemsub-bookmarks-content .subtitle-container span[style*="color"] rt {
                color: inherit !important;
            }
        `;
        document.head.appendChild(style);
    }

    // Ensure ruby in bookmark panel inherits inline colors from spans/runs
    if (!document.getElementById('cheemsub-ruby-bookmark-style')) {
        const rubyStyle = document.createElement('style');
        rubyStyle.id = 'cheemsub-ruby-bookmark-style';
        rubyStyle.textContent = `
            /* Make sure subtitle container and its children inherit colors */
            #cheemsub-bookmarks-content .subtitle-container,
            #cheemsub-bookmarks-content .subtitle-container * {
                color: inherit;
                font-family: inherit;
            }

            /* Layout for ruby inside bookmark list */
            #cheemsub-bookmarks-content .subtitle-container ruby {
                display: inline-flex;
                flex-direction: column;
                align-items: center;
                margin: 0 1px;
                text-align: center;
                line-height: 1;
            }

            /* Force rt and inner ruby nodes to inherit color from parent (including inline span color) */
            #cheemsub-bookmarks-content .subtitle-container ruby rt,
            #cheemsub-bookmarks-content .subtitle-container ruby * {
                color: inherit !important;
                opacity: 0.92;
                font-size: 0.65em;
                user-select: none;
                pointer-events: none;
            }

            /* If a span has inline color, ensure ruby inside it inherits that color */
            #cheemsub-bookmarks-content .subtitle-container span[style*="color"] ruby,
            #cheemsub-bookmarks-content .subtitle-container span[style*="color"] rt {
                color: inherit !important;
            }
        `;
        document.head.appendChild(rubyStyle);
    }

    // Create panel if it doesn't exist with improved styling
    bookmarksPanel = document.createElement('div');
    bookmarksPanel.id = 'cheemsub-bookmarks-panel';
    bookmarksPanel.style.cssText = `
        position: fixed;
        left: 50%;
        top: 50%;
        transform: translate(-50%, -50%);
        width: 520px;
        max-height: 70vh;
        background: rgba(0, 0, 0, 0.92);
        color: white;
        border-radius: 10px;
        z-index: 2147483647;
        padding: 15px;
        box-shadow: 0 4px 30px rgba(0, 0, 0, 0.6);
        overflow: hidden;
        font-family: Arial, sans-serif;
        display: flex;
        flex-direction: column;
        border: 1px solid rgba(255, 255, 255, 0.1);
        backdrop-filter: blur(5px);
        -webkit-backdrop-filter: blur(5px);
        visibility: visible;
        opacity: 1;
    `;
    
    // Add header
    const header = document.createElement('div');
    header.style.cssText = `
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 15px;
        border-bottom: 1px solid rgba(255,255,255,0.2);
        padding-bottom: 10px;
    `;
    
    const title = document.createElement('h3');
    title.textContent = 'Subtitle Bookmarks';
    title.style.margin = '0';
    
    const closeBtn = document.createElement('button');
    closeBtn.innerHTML = '&times;';
    closeBtn.style.cssText = `
        background: none;
        border: none;
        color: white;
        font-size: 20px;
        cursor: pointer;
        padding: 0 5px;
    `;
    closeBtn.onclick = () => {
        bookmarksPanel.style.visibility = 'hidden';
        bookmarksPanel.style.opacity = '0';
    };
    
    // Add the action buttons container
    const actionContainer = document.createElement('div');
    actionContainer.style.cssText = `
        display: flex;
        gap: 8px;
        margin-top: 10px;
        width: 100%;
        justify-content: center;
    `;
    
    // Export JSON button
    const exportButton = document.createElement('button');
    exportButton.textContent = 'Export JSON';
    exportButton.style.cssText = `
        background: #2196F3;
        color: white;
        border: none;
        border-radius: 4px;
        padding: 6px 12px;
        font-size: 12px;
        cursor: pointer;
    `;
    exportButton.onclick = exportBookmarksToJSON;
    
    // Import JSON button
    const importButton = document.createElement('button');
    importButton.textContent = 'Import JSON';
    importButton.style.cssText = `
        background: #4CAF50;
        color: white;
        border: none;
        border-radius: 4px;
        padding: 6px 12px;
        font-size: 12px;
        cursor: pointer;
    `;
    importButton.onclick = importBookmarksFromJSON;
    
    // Add buttons to container
    actionContainer.appendChild(exportButton);
    actionContainer.appendChild(importButton);
    
    header.appendChild(title);
    header.appendChild(closeBtn);
    bookmarksPanel.appendChild(header);
    bookmarksPanel.appendChild(actionContainer);
    
    // Add content container with improved styling
    const content = document.createElement('div');
    content.id = 'cheemsub-bookmarks-content';
    content.style.cssText = `
        flex: 1;
        overflow-y: auto;
        padding-right: 5px;
        margin-top: 10px;
        max-height: 50vh;
        scrollbar-width: thin;
        scrollbar-color: #666 #333;
    `;
    
    // Add custom scrollbar styling for webkit browsers
    const scrollbarStyle = document.createElement('style');
    scrollbarStyle.textContent = `
        #cheemsub-bookmarks-content::-webkit-scrollbar {
            width: 6px;
        }
        #cheemsub-bookmarks-content::-webkit-scrollbar-track {
            background: #333;
        }
        #cheemsub-bookmarks-content::-webkit-scrollbar-thumb {
            background-color: #666;
            border-radius: 6px;
        }
    `;
    document.head.appendChild(scrollbarStyle);
    
    bookmarksPanel.appendChild(content);
    
    // Make panel draggable
    let isDragging = false;
    let offsetX = 0;
    let offsetY = 0;
    
    header.style.cursor = 'grab';
    
    header.addEventListener('mousedown', (e) => {
        if (e.target !== closeBtn) {
            isDragging = true;
            offsetX = e.clientX - bookmarksPanel.getBoundingClientRect().left;
            offsetY = e.clientY - bookmarksPanel.getBoundingClientRect().top;
            header.style.cursor = 'grabbing';
        }
    });
    
    document.addEventListener('mousemove', (e) => {
        if (isDragging) {
            bookmarksPanel.style.left = (e.clientX - offsetX) + 'px';
            bookmarksPanel.style.top = (e.clientY - offsetY) + 'px';
            bookmarksPanel.style.transform = 'none';
        }
    });
    
    document.addEventListener('mouseup', () => {
        isDragging = false;
        header.style.cursor = 'grab';
    });
    
    document.body.appendChild(bookmarksPanel);
    
    // Render bookmarks list
    renderBookmarksList(bookmarksPanel, videoElement);
}

function renderBookmarksList(panel, videoElement) {
    const content = panel.querySelector('#cheemsub-bookmarks-content');
    if (!content) return;
    
    const bookmarks = loadBookmarksFromStorage();
    const currentUrl = window.location.href;
    
    // Filter bookmarks for current video
    const videoBookmarks = bookmarks.filter(b => {
        // Compare URLs, ignoring query parameters
        const bookmarkBaseUrl = b.videoUrl.split('?')[0].split('#')[0];
        const currentBaseUrl = currentUrl.split('?')[0].split('#')[0];
        return bookmarkBaseUrl === currentBaseUrl;
    });
    
    if (videoBookmarks.length === 0) {
        content.innerHTML = `
            <div style="text-align:center;padding:30px 20px;">
                <div style="margin-bottom:15px;opacity:0.7;font-size:20px;">No bookmarks saved for this video.</div>
                <div style="color:#aaa;font-size:14px;">Click the bookmark button once to save current subtitle.</div>
            </div>
        `;
        return;
    }
    
    // Sort by timestamp
    videoBookmarks.sort((a, b) => a.timestamp - b.timestamp);
    
    // Create list with improved styling
    let html = '<ul style="list-style:none;padding:0;margin:0;">';
    
    videoBookmarks.forEach(bookmark => {
        // Format time in HH:MM:SS format for better readability
        const hours = Math.floor(bookmark.timestamp / 3600);
        const minutes = Math.floor((bookmark.timestamp % 3600) / 60);
        const seconds = Math.floor(bookmark.timestamp % 60);
        const ms = Math.floor((bookmark.timestamp % 1) * 100);
        
        let timeStr;
        if (hours > 0) {
            timeStr = `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
        } else {
            timeStr = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
        }
        
        // Format offset value (can be positive or negative)
        const offsetStr = bookmark.offset > 0 
            ? `+${bookmark.offset.toFixed(1)}s` 
            : bookmark.offset < 0 
                ? `${bookmark.offset.toFixed(1)}s` 
                : `0s`;
        
        // Sử dụng nội dung HTML nếu có (giữ định dạng màu sắc và ruby), 
        // ngược lại sử dụng text thuần túy
        const displayContent = bookmark.htmlContent || bookmark.text;
        
        html += `
            <li data-id="${bookmark.id}" data-time="${bookmark.timestamp}" data-offset="${bookmark.offset}" 
                style="padding:8px 10px;border-bottom:1px solid rgba(255,255,255,0.1);cursor:pointer;display:flex;transition:background 0.2s ease">
                <div style="display:flex;flex-direction:column;margin-right:10px;min-width:58px;">
                    <span style="background:#ff6600;color:white;padding:2px 5px;border-radius:3px 3px 0 0;font-size:12px;text-align:center">${timeStr}</span>
                    <span style="background:#555;color:#fff;padding:1px 5px;border-radius:0 0 3px 3px;font-size:10px;text-align:center">${offsetStr}</span>
                </div>
                <div class="subtitle-container" style="flex:1;font-size:14px;line-height:1.4;overflow-wrap:break-word;">${displayContent}</div>
                <button class="delete-bookmark" data-id="${bookmark.id}" style="background:none;border:none;color:#ff4444;font-size:16px;cursor:pointer;padding:0 5px;margin-left:5px;">&times;</button>
            </li>
        `;
    });
    
    html += '</ul>';
    content.innerHTML = html;
    
    // Add click event for bookmarks
    content.querySelectorAll('li').forEach(item => {
        // Apply persisted selection on render
        if (bookmarkSelectedId && item.dataset.id === bookmarkSelectedId) {
            item.classList.add('cheemsubs-sub-selected');
        }

        item.addEventListener('mouseenter', () => {
            if (!item.classList.contains('cheemsubs-sub-selected')) {
                item.style.background = 'rgba(255,255,255,0.1)';
            }
        });
        
        item.addEventListener('mouseleave', () => {
            if (!item.classList.contains('cheemsubs-sub-selected')) {
                item.style.background = 'transparent';
            }
        });
        
        item.addEventListener('click', (e) => {
            if (e.target.classList.contains('delete-bookmark')) return;

            // Toggle single selection (green)
            const prev = content.querySelector('li.cheemsubs-sub-selected');
            if (prev && prev !== item) prev.classList.remove('cheemsubs-sub-selected');
            bookmarkSelectedId = item.dataset.id || null;
            item.classList.add('cheemsubs-sub-selected');

            const timestamp = parseFloat(item.dataset.time);
            const offset = parseFloat(item.dataset.offset || 0);
            
            // Update current offset to match the saved bookmark's offset
            const currentPreset = loadPreset();
            if (currentPreset) {
                currentPreset.timeOffset = offset;
                savePreset(currentPreset);
                
                if (window.activeSubtitleController) {
                    window.activeSubtitleController.updateOffset(offset);
                }
                
                showBookmarkNotification(`Subtitle offset set to ${offset > 0 ? '+' : ''}${offset.toFixed(1)}s`);
            }
            
            // Jump to the timestamp
            if (videoElement && !isNaN(timestamp)) {
                videoElement.currentTime = timestamp;
                videoElement.play().catch(e => console.error('Failed to play video:', e));
            }
        });
    });
    
    // Add delete functionality
    content.querySelectorAll('.delete-bookmark').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const bookmarkId = btn.dataset.id;
            // Clear selection if the deleted item was selected
            if (bookmarkSelectedId === bookmarkId) bookmarkSelectedId = null;
            deleteBookmark(bookmarkId);
            renderBookmarksList(panel, videoElement);
        });
    });
}

function showBookmarkNotification(message) {
    const notification = document.createElement('div');
    notification.style.cssText = `
        position: fixed;
        bottom: 20px;
        right: 20px;
        background: #4caf54ff;
        color: white;
        padding: 10px 15px;
        border-radius: 4px;
        z-index: 2147483647;
        font-family: Arial, sans-serif;
        font-size: 14px;
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.2);
        transition: opacity 0.3s ease;
    `;
    notification.textContent = message;
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.opacity = '0';
        setTimeout(() => notification.remove(), 300);
    }, 2000);
}

// Copy all loop subtitles without ruby (text only)
function copyAllLoopSubtitles(subsArray) {
    // Validate inputs and allow 0-second loop start/end (don't use falsy checks)
    if (window.currentLoopStart == null || window.currentLoopEnd == null || !subsArray) {
        console.log('No loop range or subtitles available');
        return;
    }

    // Read current time offset from preset so we use updated, user-adjusted timing
    let currentOffset = 0;
    try {
        const p = typeof loadPreset === 'function' ? loadPreset() : null;
        if (p && typeof p.timeOffset === 'number' && !Number.isNaN(p.timeOffset)) {
            currentOffset = p.timeOffset;
        }
    } catch (_) { /* ignore */ }

    // Convert loop time window from video-time space to subtitle-time space
    let loopStartTime = window.currentLoopStart + currentOffset;
    let loopEndTime = window.currentLoopEnd + currentOffset;

    // Normalize if user set end before start accidentally
    if (loopEndTime < loopStartTime) {
        const tmp = loopStartTime; loopStartTime = loopEndTime; loopEndTime = tmp;
    }

    const loopSubtitles = subsArray.filter(sub => {
        return (
            (sub.start >= loopStartTime && sub.start <= loopEndTime) ||
            (sub.end >= loopStartTime && sub.end <= loopEndTime) ||
            (sub.start <= loopStartTime && sub.end >= loopEndTime)
        );
    });

    if (loopSubtitles.length === 0) {
        console.log('No subtitles found in loop range');
        return;
    }

    // Extract text without ruby elements
    let allText = '';
    loopSubtitles.forEach(sub => {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = sub.text;
        
        // Remove all ruby elements completely
        const rubyElements = tempDiv.querySelectorAll('ruby, rt, rp');
        rubyElements.forEach(ruby => {
            if (ruby.tagName === 'RUBY') {
                const baseText = ruby.querySelector('rb') || ruby.firstChild;
                if (baseText) {
                    ruby.parentNode.replaceChild(document.createTextNode(baseText.textContent), ruby);
                } else {
                    ruby.remove();
                }
            } else {
                ruby.remove();
            }
        });
        
        const cleanText = tempDiv.textContent || tempDiv.innerText;
        if (cleanText.trim()) {
            allText += cleanText.trim() + '\n';
        }
    });
    
    navigator.clipboard.writeText(allText.trim()).then(() => {
        console.log('All loop subtitles copied (text only):', allText.trim());
    }).catch(err => {
        console.error('Failed to copy loop subtitles:', err);
    });
}

// Build combined loop subtitles: plain (no ruby/tags) and HTML with ruby preserved
function buildLoopSubtitlesTexts(subsArray) {
    // Return null if not ready
    if (window.currentLoopStart == null || window.currentLoopEnd == null || !subsArray) {
        return null;
    }

    let currentOffset = 0;
    try {
        const p = typeof loadPreset === 'function' ? loadPreset() : null;
        if (p && typeof p.timeOffset === 'number' && !Number.isNaN(p.timeOffset)) {
            currentOffset = p.timeOffset;
        }
    } catch (_) {}

    let loopStartTime = window.currentLoopStart + currentOffset;
    let loopEndTime = window.currentLoopEnd + currentOffset;
    if (loopEndTime < loopStartTime) { const t = loopStartTime; loopStartTime = loopEndTime; loopEndTime = t; }

    const loopSubs = subsArray.filter(sub =>
        (sub.start >= loopStartTime && sub.start <= loopEndTime) ||
        (sub.end >= loopStartTime && sub.end <= loopEndTime) ||
        (sub.start <= loopStartTime && sub.end >= loopEndTime)
    );
    if (loopSubs.length === 0) return { plain: '', html: '' };

    // Build plain without ruby/tags and html preserving ruby
    let plainLines = [];
    let htmlLines = [];
    loopSubs.forEach(sub => {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = sub.text;
        // Remove ruby completely for plain
        const rubyElements = tempDiv.querySelectorAll('ruby, rt, rp');
        rubyElements.forEach(ruby => {
            if (ruby.tagName === 'RUBY') {
                const baseText = ruby.querySelector('rb') || ruby.firstChild;
                if (baseText) {
                    ruby.parentNode.replaceChild(document.createTextNode(baseText.textContent), ruby);
                } else {
                    ruby.remove();
                }
            } else {
                ruby.remove();
            }
        });
        const cleanText = (tempDiv.textContent || tempDiv.innerText || '').trim();
        if (cleanText) plainLines.push(cleanText);
        const htmlText = (sub.text || '').trim();
        if (htmlText) htmlLines.push(htmlText);
    });

    return { plain: plainLines.join('\n'), html: htmlLines.join('<br>') };
}

// Parse SRT content function (from the original bookmark script)
function parseSRT(s) {
    if (s.includes("<div class='block'>")) {
        let d = document.createElement('div');
        d.innerHTML = s;
        return [...d.querySelectorAll('.block')].map(b => {
            let t = b.querySelector('.timestamp')?.textContent || '';
            let p = b.querySelector('p')?.innerHTML || '';
            let m = t.match(/(\d+):(\d+):(\d+),(\d+)\s+-->\s+(\d+):(\d+):(\d+),(\d+)/);
            if (!m) return null;
            let start = +m[1] * 3600 + +m[2] * 60 + +m[3] + m[4] / 1e3;
            let end = +m[5] * 3600 + +m[6] * 60 + +m[7] + m[8] / 1e3;
            return { start, end, text: p };
        }).filter(Boolean);
    } else {
        return s.split(/\n\s*\n/).map(b => {
            let l = b.trim().split('\n');
            if (l.length < 2) return null;
            let m = l[1].match(/(\d+):(\d+):(\d+),(\d+)\s+-->\s+(\d+):(\d+):(\d+),(\d+)/);
            if (!m) return null;
            let start = +m[1] * 3600 + +m[2] * 60 + +m[3] + m[4] / 1e3;
            let end = +m[5] * 3600 + +m[6] * 60 + +m[7] + m[8] / 1e3;
            let text = l.slice(2).join('\n');
            return { start, end, text };
        }).filter(Boolean);
    }
}

// Load font if needed
function loadFontIfNeeded(f) {
    // Skip loading if font is already in the main Google Fonts link or is a standard font
    if (!f || f === 'sans-serif' || f === 'serif' || f === 'monospace') return;
    
    const fontId = 'googleFont_' + f.replace(/\s+/g, '');
    
    if (document.getElementById(fontId)) return; // Already loaded
    
    // Check if font is already in the main Google Fonts link
    const mainFontsLink = document.getElementById('cheemsubs-fonts');
    if (mainFontsLink && mainFontsLink.href.includes(encodeURIComponent(f))) {
        return; // Font is already loaded in main link
    }
    
    let fontUrl = '';
    
    switch(f) {
        case 'Kosugi Maru':
            fontUrl = 'https://fonts.googleapis.com/css2?family=Kosugi+Maru&display=swap';
            break;
        case 'Yuji Mai':
            fontUrl = 'https://fonts.googleapis.com/css2?family=Yuji+Mai&display=swap';
            break;
        case 'Cherry Bomb One':
            fontUrl = 'https://fonts.googleapis.com/css2?family=Cherry+Bomb+One&display=swap';
            break;
        case 'RocknRoll One':
            fontUrl = 'https://fonts.googleapis.com/css2?family=RocknRoll+One&display=swap';
            break;
        case 'Zen Kurenaido':
            fontUrl = 'https://fonts.googleapis.com/css2?family=Zen+Kurenaido&display=swap';
            break;
        case 'Stick':
            fontUrl = 'https://fonts.googleapis.com/css2?family=Stick&display=swap';
            break;
        case 'Yuji Syuku':
            fontUrl = 'https://fonts.googleapis.com/css2?family=Yuji+Syuku&display=swap';
            break;
        case 'Zen Maru Gothic':
            fontUrl = 'https://fonts.googleapis.com/css2?family=Zen+Maru+Gothic&display=swap';
            break;
        case 'Kiwi Maru':
            fontUrl = 'https://fonts.googleapis.com/css2?family=Kiwi+Maru&display=swap';
            break;
        case 'New Tegomin':
            fontUrl = 'https://fonts.googleapis.com/css2?family=New+Tegomin&display=swap';
            break;
        case 'Kaisei HarunoUmi':
            fontUrl = 'https://fonts.googleapis.com/css2?family=Kaisei+HarunoUmi&display=swap';
            break;
        case 'DotGothic16':
            fontUrl = 'https://fonts.googleapis.com/css2?family=DotGothic16&display=swap';
            break;
        case 'Yusei Magic':
            fontUrl = 'https://fonts.googleapis.com/css2?family=Yusei+Magic&display=swap';
            break;
        case 'Hachi Maru Pop':
            fontUrl = 'https://fonts.googleapis.com/css2?family=Hachi+Maru+Pop&display=swap';
            break;
        default:
            return; // No need to load standard fonts or Adobe fonts
    }
    
    if (fontUrl) {
        const link = document.createElement('link');
        link.id = fontId;
        link.rel = 'stylesheet';
        link.href = fontUrl;
        link.onload = () => {
            console.log(`Font loaded: ${f}`);
        };
        link.onerror = () => {
            console.warn(`Failed to load font: ${f}`);
        };
        document.head.appendChild(link);
    }
}

// Save and load presets
function savePreset(p) {
    localStorage.setItem('subtitle_preset', JSON.stringify(p));
}

function loadPreset() {
    try {
        return JSON.parse(localStorage.getItem('subtitle_preset')) || {};
    } catch (e) {
        return {};
    }
}

function clearPreset() {
    localStorage.removeItem('subtitle_preset');
}

// Progress notification functions
function createProgressNotification(title, message) {
    const notification = document.createElement('div');
    notification.className = 'progress-notification';
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: rgba(0, 0, 0, 0.9);
        color: white;
        padding: 15px 20px;
        border-radius: 8px;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
        z-index: 10000;
        font-family: Arial, sans-serif;
        font-size: 14px;
        min-width: 300px;
        max-width: 400px;
    `;
    
    notification.innerHTML = `
        <div style="font-weight: bold; margin-bottom: 8px;">${title}</div>
        <div class="progress-message" style="margin-bottom: 10px;">${message}</div>
        <div style="background: #333; height: 6px; border-radius: 3px; overflow: hidden;">
            <div class="progress-bar" style="background: linear-gradient(90deg, #4CAF50, #45a049); height: 100%; width: 0%; transition: width 0.3s ease;"></div>
        </div>
        <div class="progress-percent" style="text-align: right; font-size: 12px; margin-top: 5px; color: #ccc;">0%</div>
    `;
    
    document.body.appendChild(notification);
    return notification;
}

function updateProgressNotification(notification, message, percent) {
    if (!notification) return;
    
    const messageEl = notification.querySelector('.progress-message');
    const progressBar = notification.querySelector('.progress-bar');
    const percentEl = notification.querySelector('.progress-percent');
    
    if (messageEl) messageEl.textContent = message;
    if (progressBar) progressBar.style.width = `${Math.min(100, Math.max(0, percent))}%`;
    if (percentEl) percentEl.textContent = `${Math.round(percent)}%`;
    
    console.log(`Progress: ${percent}% - ${message}`);
}

function closeProgressNotification(notification) {
    if (notification && notification.parentNode) {
        notification.style.opacity = '0';
        notification.style.transform = 'translateX(100%)';
        setTimeout(() => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 300);
    }
}

// Export cache function - xuất cache thành ZIP với thanh tiến trình
async function exportCache() {
    let progressNotification = null;
    
    try {
        // Tạo progress notification
        progressNotification = createProgressNotification('Export Progress', 'Initializing...');
        
        // Try native ZIP approach or fallback to multi-file download
        let useNativeZip = false;
        
        if (typeof JSZip === 'undefined') {
            updateProgressNotification(progressNotification, 'JSZip not available, using alternative method...', 15);
            console.warn('JSZip library not available, using native multi-file export');
            useNativeZip = false; // Set to multi-file download mode
        } else {
            useNativeZip = true;
        }
        
        if (useNativeZip) {
            // Original ZIP export with JSZip
            return await exportAsZip(progressNotification);
        } else {
            // Alternative: export as separate files
            return await exportAsMultipleFiles(progressNotification);
        }
        const zip = new JSZip();
        
        // 1. Lấy dữ liệu text cơ bản
        updateProgressNotification(progressNotification, 'Loading vocabulary data...', 30);
        const vocabularyNotes = await loadVocabularyNotes();
        const vocabularyColumns = loadColumnConfig();
        const subtitlePreset = loadPreset();
        const noteSheetPosition = loadNoteSheetPosition();
        const flashcardData = JSON.parse(localStorage.getItem('flashcardResizePosition') || 'null');
        const flashcardColumns = JSON.parse(localStorage.getItem('flashcardDisplayColumns') || 'null');
        
        // 2. Tạo data.json chỉ chứa text data
        const textData = {
            vocabularyNotes: vocabularyNotes || [],
            vocabularyColumns: vocabularyColumns || [],
            subtitlePreset: subtitlePreset || {},
            noteSheetPosition: noteSheetPosition || {},
            flashcardData,
            flashcardColumns,
            exportedAt: new Date().toISOString(),
            version: '3.0', // ZIP format version
            format: 'zip_separated'
        };
        
        zip.file('data.json', JSON.stringify(textData, null, 2));
        
        // 3. Xử lý ảnh từ localStorage
        updateProgressNotification(progressNotification, 'Processing images...', 50);
        const imagesFolder = zip.folder('images');
        let imageCount = 0;
        const imageMapping = {};
        
        // Count total images first
        const imageKeys = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && key.startsWith('noteImage_')) {
                imageKeys.push(key);
            }
        }
        
        for (let i = 0; i < imageKeys.length; i++) {
            const key = imageKeys[i];
            const imageData = localStorage.getItem(key);
            if (imageData && imageData.startsWith('data:image/')) {
                try {
                    // Extract image type and convert to blob
                    const mimeMatch = imageData.match(/data:image\/([^;]+);base64,(.+)/);
                    if (mimeMatch) {
                        const extension = mimeMatch[1];
                        const base64Data = mimeMatch[2];
                        const fileName = `${key}.${extension}`;
                        
                        imagesFolder.file(fileName, base64Data, { base64: true });
                        imageMapping[key] = fileName;
                        imageCount++;
                        
                        // Update progress
                        const imgProgress = 50 + Math.floor((i + 1) / imageKeys.length * 20);
                        updateProgressNotification(progressNotification, `Processing images... (${i + 1}/${imageKeys.length})`, imgProgress);
                    }
                } catch (err) {
                    console.warn(`Lỗi xử lý ảnh ${key}:`, err);
                }
            }
        }
        
        // 4. Xử lý video từ IndexedDB
        updateProgressNotification(progressNotification, 'Processing videos...', 70);
        const videosFolder = zip.folder('videos');
        let videoCount = 0;
        const videoMapping = {};
        
        try {
            if (!videoStorageDB && typeof initVideoStorage === 'function') {
                updateProgressNotification(progressNotification, 'Initializing video database...', 72);
                await initVideoStorage();
            }
            
            if (videoStorageDB) {
                updateProgressNotification(progressNotification, 'Reading videos from database...', 75);
                const transaction = videoStorageDB.transaction(['videos'], 'readonly');
                const store = transaction.objectStore('videos');
                const allVideos = await new Promise((resolve, reject) => {
                    const request = store.getAll();
                    request.onsuccess = () => resolve(request.result || []);
                    request.onerror = () => reject(request.error);
                });
                
                console.log(`Found ${allVideos.length} videos to export`);
                
                for (let i = 0; i < allVideos.length; i++) {
                    const video = allVideos[i];
                    if (video.videoBlob) {
                        try {
                            // Determine extension based on blob type
                            const extension = video.videoBlob.type === 'video/mp4' ? 'mp4' : 'webm';
                            const fileName = `video_${video.noteId}.${extension}`;
                            videosFolder.file(fileName, video.videoBlob);
                            videoMapping[`video_${video.noteId}`] = {
                                fileName: fileName,
                                noteId: video.noteId,
                                timestamp: video.timestamp,
                                duration: video.duration,
                                type: video.videoBlob.type
                            };
                            videoCount++;
                            
                            // Update progress
                            const videoProgress = 75 + Math.floor((i + 1) / allVideos.length * 10);
                            updateProgressNotification(progressNotification, `Processing videos... (${i + 1}/${allVideos.length})`, videoProgress);
                        } catch (err) {
                            console.warn(`Lỗi xử lý video ${video.noteId}:`, err);
                        }
                    }
                }
            } else {
                console.warn('Video database not available');
            }
        } catch (error) {
            console.warn('Không thể truy xuất video:', error);
            updateProgressNotification(progressNotification, `Warning: ${error.message}`, 85);
        }
        
        // 5. Tạo manifest.json với mapping info
        const manifest = {
            exportInfo: {
                exportedAt: new Date().toISOString(),
                version: '3.0',
                format: 'zip_separated'
            },
            statistics: {
                vocabularyCount: (vocabularyNotes || []).length,
                imageCount: imageCount,
                videoCount: videoCount
            },
            fileMapping: {
                images: imageMapping,
                videos: videoMapping
            }
        };
        
        zip.file('manifest.json', JSON.stringify(manifest, null, 2));
        
        // 6. Tạo README.txt
        const readme = `CHEEMSUB Backup Export
========================

Cấu trúc thư mục:
├── data.json          - Dữ liệu text (từ vựng, cài đặt)
├── manifest.json      - Thông tin export và mapping files
├── images/            - Thư mục chứa tất cả ảnh
│   ├── noteImage_123.png
│   └── noteImage_456.jpg
└── videos/            - Thư mục chứa tất cả video
    ├── video_123.webm
    └── video_456.webm

Thống kê:
- Từ vựng: ${(vocabularyNotes || []).length}
- Ảnh: ${imageCount}
- Video: ${videoCount}
- Xuất lúc: ${new Date().toLocaleString('vi-VN')}

Để import lại, sử dụng nút Import (xanh) và chọn file .zip này.
`;
        
        zip.file('README.txt', readme);
        
        // 7. Tạo và download ZIP file
        updateProgressNotification(progressNotification, 'Generating ZIP file...', 90);
        const zipBlob = await zip.generateAsync({ 
            type: 'blob',
            compression: 'DEFLATE',
            compressionOptions: { level: 6 }
        });
        
        updateProgressNotification(progressNotification, 'Preparing download...', 95);
        const url = URL.createObjectURL(zipBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `cheemsubs-backup-${new Date().toISOString().slice(0, 10)}.zip`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        // Complete progress
        updateProgressNotification(progressNotification, 'Export completed!', 100);
        setTimeout(() => {
            closeProgressNotification(progressNotification);
            showNotification(`✅ Export ZIP thành công! ${(vocabularyNotes || []).length} từ vựng, ${imageCount} ảnh, ${videoCount} video`, 'success');
        }, 1000);
        
    } catch (error) {
        console.error('Export error:', error);
        if (progressNotification) {
            closeProgressNotification(progressNotification);
        }
        showNotification(`❌ Lỗi export: ${error.message}`, 'error');
    }
}

// Export as ZIP using JSZip (when available)
// Helper function to load video blob from multiple sources
// Helper function to extract images from vocabulary notes
async function extractImagesFromVocabularyNotes(vocabularyNotes, progressCallback) {
    const imageMapping = {};
    let imageCount = 0;
    
    for (let i = 0; i < vocabularyNotes.length; i++) {
        const note = vocabularyNotes[i];
        if (note.image) {
            try {
                const imageInfo = typeof note.image === 'string' ? JSON.parse(note.image) : note.image;
                if (imageInfo && imageInfo.dataUrl && imageInfo.dataUrl.startsWith('data:image/')) {
                    const mimeMatch = imageInfo.dataUrl.match(/data:image\/([^;]+);base64,(.+)/);
                    if (mimeMatch) {
                        const extension = mimeMatch[1];
                        const base64Data = mimeMatch[2];
                        const fileName = `noteImage_${note.id}.${extension}`;
                        
                        imageMapping[`noteImage_${note.id}`] = {
                            fileName: fileName,
                            noteId: note.id,
                            base64Data: base64Data,
                            originalFilename: imageInfo.filename || fileName,
                            timestamp: imageInfo.timestamp,
                            source: imageInfo.source || 'vocabulary_note',
                            size: imageInfo.dataUrl.length
                        };
                        imageCount++;
                        console.log(`Found image for note ${note.id}: ${fileName}`);
                        
                        if (progressCallback) {
                            progressCallback(i + 1, vocabularyNotes.length);
                        }
                    }
                }
            } catch (err) {
                console.warn(`Lỗi xử lý ảnh cho note ${note.id}:`, err);
            }
        }
    }
    
    return { imageMapping, imageCount };
}

async function loadVideoBlob(video) {
    let videoBlob = null;
    
    // Try direct videoBlob first
    if (video.videoBlob) {
        videoBlob = video.videoBlob;
        console.log(`Video ${video.noteId}: Using direct videoBlob`);
        return videoBlob;
    }
    
    // Try loading from recordings database using recordingId
    if (video.recordingId && recordingsDB) {
        try {
            const recTransaction = recordingsDB.transaction(['recordings'], 'readonly');
            const recStore = recTransaction.objectStore('recordings');
            const recording = await new Promise((resolve, reject) => {
                const request = recStore.get(video.recordingId);
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
            
            if (recording && recording.videoData) {
                videoBlob = recording.videoData;
                console.log(`Video ${video.noteId}: Loaded from recordings DB via recordingId ${video.recordingId}`);
                return videoBlob;
            }
        } catch (err) {
            console.warn(`Failed to load recording ${video.recordingId}:`, err);
        }
    }
    
    // Check video cache as last resort
    if (videoStorageDB && videoStorageDB.objectStoreNames.contains('videoCache')) {
        try {
            const cacheTransaction = videoStorageDB.transaction(['videoCache'], 'readonly');
            const cacheStore = cacheTransaction.objectStore('videoCache');
            const cachedVideo = await new Promise((resolve, reject) => {
                const request = cacheStore.get(video.noteId);
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
            
            if (cachedVideo && cachedVideo.videoBlob) {
                videoBlob = cachedVideo.videoBlob;
                console.log(`Video ${video.noteId}: Loaded from video cache`);
                return videoBlob;
            }
        } catch (err) {
            console.warn(`Failed to load from video cache for ${video.noteId}:`, err);
        }
    }
    
    console.warn(`No video blob found for noteId ${video.noteId} (recordingId: ${video.recordingId})`);
    return null;
}

async function exportAsZip(progressNotification) {
    try {
        updateProgressNotification(progressNotification, 'Creating ZIP structure...', 20);
        const zip = new JSZip();
        
        // 1. Lấy dữ liệu text cơ bản
        updateProgressNotification(progressNotification, 'Loading vocabulary data...', 30);
        const vocabularyNotes = await loadVocabularyNotes();
        const vocabularyColumns = loadColumnConfig();
        const subtitlePreset = loadPreset();
        const noteSheetPosition = loadNoteSheetPosition();
        const flashcardData = JSON.parse(localStorage.getItem('flashcardResizePosition') || 'null');
        const flashcardColumns = JSON.parse(localStorage.getItem('flashcardDisplayColumns') || 'null');
        
        // 2. Tạo data.json chỉ chứa text data
        const textData = {
            vocabularyNotes: vocabularyNotes || [],
            vocabularyColumns: vocabularyColumns || [],
            subtitlePreset: subtitlePreset || {},
            noteSheetPosition: noteSheetPosition || {},
            flashcardData,
            flashcardColumns,
            exportedAt: new Date().toISOString(),
            version: '3.0', // ZIP format version
            format: 'zip_separated'
        };
        
        zip.file('data.json', JSON.stringify(textData, null, 2));
        
        // 3. Xử lý ảnh từ vocabulary notes
        updateProgressNotification(progressNotification, 'Processing images...', 50);
        const imagesFolder = zip.folder('images');
        
        const { imageMapping, imageCount } = await extractImagesFromVocabularyNotes(vocabularyNotes, (current, total) => {
            const imgProgress = 50 + Math.floor(current / total * 20);
            updateProgressNotification(progressNotification, `Processing images... (${current}/${total})`, imgProgress);
        });
        
        // Add images to ZIP
        Object.values(imageMapping).forEach(imageInfo => {
            imagesFolder.file(imageInfo.fileName, imageInfo.base64Data, { base64: true });
        });
        
        // 4. Xử lý video từ IndexedDB
        updateProgressNotification(progressNotification, 'Processing videos...', 70);
        const videosFolder = zip.folder('videos');
        let videoCount = 0;
        const videoMapping = {};
        
        try {
            if (!videoStorageDB && typeof initVideoStorage === 'function') {
                updateProgressNotification(progressNotification, 'Initializing video database...', 72);
                await initVideoStorage();
            }
            
            if (videoStorageDB) {
                updateProgressNotification(progressNotification, 'Reading videos from database...', 75);
                const transaction = videoStorageDB.transaction(['videos'], 'readonly');
                const store = transaction.objectStore('videos');
                const allVideos = await new Promise((resolve, reject) => {
                    const request = store.getAll();
                    request.onsuccess = () => resolve(request.result || []);
                    request.onerror = () => reject(request.error);
                });
                
                console.log(`Found ${allVideos.length} videos to export`);
                for (let i = 0; i < allVideos.length; i++) {
                    const video = allVideos[i];
                    const videoBlob = await loadVideoBlob(video);
                    
                    if (videoBlob) {
                        try {
                            // Determine extension based on blob type
                            const extension = videoBlob.type === 'video/mp4' ? 'mp4' : 'webm';
                            const fileName = `video_${video.noteId}.${extension}`;
                            videosFolder.file(fileName, videoBlob);
                            videoMapping[`video_${video.noteId}`] = {
                                fileName: fileName,
                                noteId: video.noteId,
                                timestamp: video.timestamp || video.createdAt,
                                duration: video.duration,
                                type: videoBlob.type || "video/webm",
                                size: videoBlob.size
                            };
                            videoCount++;
                            console.log(`Exported video ${video.noteId} (${(videoBlob.size / 1024 / 1024).toFixed(2)}MB)`);
                            
                            // Update progress
                            const videoProgress = 75 + Math.floor((i + 1) / allVideos.length * 10);
                            updateProgressNotification(progressNotification, `Processing videos... (${i + 1}/${allVideos.length})`, videoProgress);
                        } catch (err) {
                            console.warn(`Lỗi xử lý video ${video.noteId}:`, err);
                        }
                    } else {
                        console.warn(`No video blob found for noteId ${video.noteId} (recordingId: ${video.recordingId})`);
                    }
                }
            } else {
                console.warn('Video database not available');
            }
        } catch (error) {
            console.warn('Không thể truy xuất video:', error);
            updateProgressNotification(progressNotification, `Warning: ${error.message}`, 85);
        }
        
        // 5. Tạo manifest.json với mapping info
        const manifest = {
            exportInfo: {
                exportedAt: new Date().toISOString(),
                version: '3.0',
                format: 'zip_separated'
            },
            statistics: {
                vocabularyCount: (vocabularyNotes || []).length,
                imageCount: imageCount,
                videoCount: videoCount
            },
            fileMapping: {
                images: imageMapping,
                videos: videoMapping
            }
        };
        
        zip.file('manifest.json', JSON.stringify(manifest, null, 2));
        
        // 6. Tạo README.txt
        const readme = `CHEEMSUB Backup Export
========================

Cấu trúc thư mục:
├── data.json          - Dữ liệu text (từ vựng, cài đặt)
├── manifest.json      - Thông tin export và mapping files
├── images/            - Thư mục chứa tất cả ảnh
│   ├── noteImage_123.png
│   └── noteImage_456.jpg
└── videos/            - Thư mục chứa tất cả video
    ├── video_123.webm
    └── video_456.webm

Thống kê:
- Từ vựng: ${(vocabularyNotes || []).length}
- Ảnh: ${imageCount}
- Video: ${videoCount}
- Xuất lúc: ${new Date().toLocaleString('vi-VN')}

Để import lại, sử dụng nút Import (xanh) và chọn file .zip này.
`;
        
        zip.file('README.txt', readme);
        
        // 7. Tạo và download ZIP file
        updateProgressNotification(progressNotification, 'Generating ZIP file...', 90);
        const zipBlob = await zip.generateAsync({ 
            type: 'blob',
            compression: 'DEFLATE',
            compressionOptions: { level: 6 }
        });
        
        updateProgressNotification(progressNotification, 'Preparing download...', 95);
        const url = URL.createObjectURL(zipBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `cheemsubs-backup-${new Date().toISOString().slice(0, 10)}.zip`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        // Complete progress
        updateProgressNotification(progressNotification, 'Export completed!', 100);
        setTimeout(() => {
            closeProgressNotification(progressNotification);
            showNotification(`✅ Export ZIP thành công! ${(vocabularyNotes || []).length} từ vựng, ${imageCount} ảnh, ${videoCount} video`, 'success');
        }, 1000);
        
    } catch (error) {
        console.error('ZIP export error:', error);
        throw error;
    }
}

// Export as multiple separate files (fallback when JSZip not available)
async function exportAsMultipleFiles(progressNotification) {
    try {
        // 1. Lấy dữ liệu text cơ bản
        updateProgressNotification(progressNotification, 'Loading vocabulary data...', 30);
        const vocabularyNotes = await loadVocabularyNotes();
        const vocabularyColumns = loadColumnConfig();
        const subtitlePreset = loadPreset();
        const noteSheetPosition = loadNoteSheetPosition();
        const flashcardData = JSON.parse(localStorage.getItem('flashcardResizePosition') || 'null');
        const flashcardColumns = JSON.parse(localStorage.getItem('flashcardDisplayColumns') || 'null');
        
        // 2. Tạo data.json chỉ chứa text data
        const textData = {
            vocabularyNotes: vocabularyNotes || [],
            vocabularyColumns: vocabularyColumns || [],
            subtitlePreset: subtitlePreset || {},
            noteSheetPosition: noteSheetPosition || {},
            flashcardData,
            flashcardColumns,
            exportedAt: new Date().toISOString(),
            version: '3.0-multifile',
            format: 'separated_files'
        };
        
        // 3. Download data.json first
        updateProgressNotification(progressNotification, 'Downloading data file...', 40);
        const jsonBlob = new Blob([JSON.stringify(textData, null, 2)], { type: 'application/json' });
        downloadFile(jsonBlob, `cheemsubs-data-${new Date().toISOString().slice(0, 10)}.json`);
        
        // 4. Download images from vocabulary notes
        updateProgressNotification(progressNotification, 'Processing images...', 50);
        
        const { imageMapping, imageCount } = await extractImagesFromVocabularyNotes(vocabularyNotes, (current, total) => {
            const imgProgress = 50 + Math.floor(current / total * 20);
            updateProgressNotification(progressNotification, `Processing images... (${current}/${total})`, imgProgress);
        });
        
        // Download each image as separate file
        let downloadedImages = 0;
        for (const [key, imageInfo] of Object.entries(imageMapping)) {
            try {
                // Convert base64 to blob
                const byteCharacters = atob(imageInfo.base64Data);
                const byteNumbers = new Array(byteCharacters.length);
                for (let j = 0; j < byteCharacters.length; j++) {
                    byteNumbers[j] = byteCharacters.charCodeAt(j);
                }
                const byteArray = new Uint8Array(byteNumbers);
                const blob = new Blob([byteArray], { type: `image/${imageInfo.fileName.split('.').pop()}` });
                
                downloadFile(blob, imageInfo.fileName);
                downloadedImages++;
                
                // Update progress
                const imgProgress = 50 + Math.floor(downloadedImages / imageCount * 20);
                updateProgressNotification(progressNotification, `Downloading images... (${downloadedImages}/${imageCount})`, imgProgress);
                
                // Longer delay to prevent browser from blocking downloads
                await new Promise(resolve => setTimeout(resolve, 500));
            } catch (err) {
                console.warn(`Lỗi download ảnh ${imageInfo.fileName}:`, err);
            }
        }
        
        // 5. Download videos
        updateProgressNotification(progressNotification, 'Processing videos...', 70);
        let videoCount = 0;
        const videoMapping = {};
        
        try {
            if (!videoStorageDB && typeof initVideoStorage === 'function') {
                await initVideoStorage();
            }
            
            if (videoStorageDB) {
                const transaction = videoStorageDB.transaction(['videos'], 'readonly');
                const store = transaction.objectStore('videos');
                const allVideos = await new Promise((resolve, reject) => {
                    const request = store.getAll();
                    request.onsuccess = () => resolve(request.result || []);
                    request.onerror = () => reject(request.error);
                });
                
                for (let i = 0; i < allVideos.length; i++) {
                    const video = allVideos[i];
                    const videoBlob = await loadVideoBlob(video);
                    
                    if (videoBlob) {
                        try {
                            // Determine extension based on blob type
                            const extension = videoBlob.type === 'video/mp4' ? 'mp4' : 'webm';
                            const fileName = `video_${video.noteId}.${extension}`;
                            downloadFile(videoBlob, fileName);
                            videoMapping[`video_${video.noteId}`] = {
                                fileName: fileName,
                                noteId: video.noteId,
                                timestamp: video.timestamp || video.createdAt,
                                duration: video.duration,
                                type: videoBlob.type || 'video/webm',
                                size: videoBlob.size
                            };
                            videoCount++;
                            console.log(`Downloaded video ${video.noteId} (${(videoBlob.size / 1024 / 1024).toFixed(2)}MB)`);
                            
                            // Update progress
                            const videoProgress = 70 + Math.floor((i + 1) / allVideos.length * 15);
                            updateProgressNotification(progressNotification, `Downloading videos... (${i + 1}/${allVideos.length})`, videoProgress);
                            
                            // Delay to prevent browser blocking
                            await new Promise(resolve => setTimeout(resolve, 400));
                        } catch (err) {
                            console.warn(`Lỗi xử lý video ${video.noteId}:`, err);
                        }
                    } else {
                        console.warn(`No video blob found for noteId ${video.noteId} (recordingId: ${video.recordingId})`);
                    }
                }
            }
        } catch (error) {
            console.warn('Không thể truy xuất video:', error);
        }
        
        // 6. Create and download manifest.json
        updateProgressNotification(progressNotification, 'Creating manifest...', 85);
        const manifest = {
            exportInfo: {
                exportedAt: new Date().toISOString(),
                version: '3.0',
                format: 'separated_files'
            },
            statistics: {
                vocabularyCount: (vocabularyNotes || []).length,
                imageCount: imageCount,
                videoCount: videoCount
            },
            fileMapping: {
                images: imageMapping,
                videos: videoMapping
            },
            instructions: {
                howToImport: "To import: 1) Create a folder 2) Put all files in: data.json, images/, videos/, manifest.json 3) Compress to ZIP 4) Use Import button",
                requiredFiles: ["data.json", "manifest.json"],
                optionalFolders: ["images/", "videos/"]
            }
        };
        
        const manifestBlob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
        downloadFile(manifestBlob, 'manifest.json');
        
        // Small delay after manifest
        await new Promise(resolve => setTimeout(resolve, 300));
        
        // Complete progress
        updateProgressNotification(progressNotification, 'Export completed!', 100);
        setTimeout(() => {
            closeProgressNotification(progressNotification);
            showNotification(`✅ Export files thành công! ${(vocabularyNotes || []).length} từ vựng, ${imageCount} ảnh, ${videoCount} video + manifest.json`, 'success');
        }, 1000);
        
    } catch (error) {
        console.error('Multi-file export error:', error);
        throw error;
    }
}

// Track downloaded videos to prevent duplicates
const downloadedVideos = new Set();

// Auto-download recorded video when record button turns green
async function autoDownloadRecordedVideo(recordingId) {
    try {
        if (!recordingId) {
            console.warn('No recording ID provided for auto-download');
            return;
        }
        
        // Check if already downloaded
        if (downloadedVideos.has(recordingId)) {
            console.log('Video already downloaded, skipping:', recordingId);
            return;
        }
        
        // Load recording from IndexedDB
        const recording = await loadRecording(recordingId);
        if (!recording || !recording.videoData) {
            console.warn('Recording not found or no video data for auto-download:', recordingId);
            return;
        }
        
        // Mark as downloaded before downloading to prevent race conditions
        downloadedVideos.add(recordingId);
        
        // Generate filename with timestamp and video title
        const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
        const videoTitle = recording.videoTitle ? recording.videoTitle.substring(0, 30).replace(/[^\w\-_.]/g, '_') : 'video';
        // Use MP4 extension since we convert to MP4 in recording process
        const extension = recording.videoData.type === 'video/mp4' ? 'mp4' : 'webm';
        const filename = `cheemsub_${videoTitle}_${timestamp}.${extension}`;
        
        // Download the video
        downloadFile(recording.videoData, filename);
        
        // Show notification
        showNotification(`✅ Video đã được tải xuống tự động: ${filename}`, 'success');
        console.log('Auto-downloaded video:', filename);
        
    } catch (error) {
        console.error('Error auto-downloading video:', error);
        showNotification('Lỗi khi tự động tải video xuống', 'error');
        // Remove from downloaded set if error occurred
        downloadedVideos.delete(recordingId);
    }
}

// Helper function to download a file
function downloadFile(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

// Import cache function - hỗ trợ cả JSON cũ và ZIP format mới
async function importCache() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.zip';
    
    input.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        
        if (file.name.endsWith('.zip')) {
            await importFromZip(file);
        } else if (file.name.endsWith('.json')) {
            await importFromJson(file);
        } else {
            showNotification('❌ File không được hỗ trợ! Chỉ chấp nhận .json hoặc .zip', 'error');
        }
    };
    
    input.click();
}

// Import từ file ZIP format mới
async function importFromZip(file) {
    try {
        showNotification('Đang xử lý file ZIP...', 'info');
        
        // Load JSZip if needed
        if (typeof JSZip === 'undefined') {
            const script = document.createElement('script');
            script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
            script.onload = () => importFromZip(file);
            document.head.appendChild(script);
            return;
        }
        
        const zip = await JSZip.loadAsync(file);
        
        // 1. Đọc manifest.json để lấy thông tin
        const manifestFile = zip.file('manifest.json');
        if (!manifestFile) {
            throw new Error('File ZIP thiếu manifest.json');
        }
        
        const manifest = JSON.parse(await manifestFile.async('text'));
        const stats = manifest.statistics;
        
        // 2. Hiển thị thông tin và xác nhận
        let confirmMessage = `Import dữ liệu từ ZIP backup (version ${manifest.exportInfo.version})?\n`;
        confirmMessage += `- ${stats.vocabularyCount || 0} từ vựng\n`;
        confirmMessage += `- ${stats.imageCount || 0} ảnh\n`;
        confirmMessage += `- ${stats.videoCount || 0} video\n`;
        confirmMessage += '\nDữ liệu hiện tại sẽ bị ghi đè!';
        
        if (!confirm(confirmMessage)) return;
        
        // 3. Import text data từ data.json
        const dataFile = zip.file('data.json');
        if (!dataFile) {
            throw new Error('File ZIP thiếu data.json');
        }
        
        const textData = JSON.parse(await dataFile.async('text'));
        
        // Import vocabulary data
        if (textData.vocabularyNotes) {
            await window.saveVocabularyNotesToDB(textData.vocabularyNotes);
        }
        if (textData.vocabularyColumns) {
            localStorage.setItem('vocabularyColumns', JSON.stringify(textData.vocabularyColumns));
        }
        if (textData.subtitlePreset) {
            localStorage.setItem('subtitle_preset', JSON.stringify(textData.subtitlePreset));
        }
        if (textData.noteSheetPosition) {
            localStorage.setItem('notesheet_position', JSON.stringify(textData.noteSheetPosition));
        }
        if (textData.flashcardData) {
            localStorage.setItem('flashcardResizePosition', JSON.stringify(textData.flashcardData));
        }
        if (textData.flashcardColumns) {
            localStorage.setItem('flashcardDisplayColumns', JSON.stringify(textData.flashcardColumns));
        }
        
        // 4. Import images từ thư mục images/
        const imagesFolder = zip.folder('images');
        if (imagesFolder && manifest.fileMapping.images) {
            showNotification('Đang import ảnh...', 'info');
            for (const [originalKey, fileName] of Object.entries(manifest.fileMapping.images)) {
                const imageFile = imagesFolder.file(fileName);
                if (imageFile) {
                    const imageBlob = await imageFile.async('blob');
                    const reader = new FileReader();
                    const base64Data = await new Promise((resolve) => {
                        reader.onload = () => resolve(reader.result);
                        reader.readAsDataURL(imageBlob);
                    });
                    localStorage.setItem(originalKey, base64Data);
                }
            }
        }
        
        // 5. Import videos từ thư mục videos/
        const videosFolder = zip.folder('videos');
        if (videosFolder && manifest.fileMapping.videos) {
            showNotification('Đang import video...', 'info');
            
            if (!videoStorageDB) await initVideoStorage();
            
            // Clear existing videos
            const transaction = videoStorageDB.transaction(['videos'], 'readwrite');
            const store = transaction.objectStore('videos');
            await new Promise((resolve, reject) => {
                const clearRequest = store.clear();
                clearRequest.onsuccess = () => resolve();
                clearRequest.onerror = () => reject(clearRequest.error);
            });
            
            // Import each video
            for (const videoInfo of Object.values(manifest.fileMapping.videos)) {
                const videoFile = videosFolder.file(videoInfo.fileName);
                if (videoFile) {
                    try {
                        const videoBlob = await videoFile.async('blob');
                        const videoRecord = {
                            noteId: videoInfo.noteId,
                            videoBlob: videoBlob,
                            timestamp: videoInfo.timestamp,
                            duration: videoInfo.duration
                        };
                        
                        await new Promise((resolve, reject) => {
                            const addRequest = store.add(videoRecord);
                            addRequest.onsuccess = () => resolve();
                            addRequest.onerror = () => reject(addRequest.error);
                        });
                    } catch (err) {
                        console.warn(`Lỗi import video ${videoInfo.fileName}:`, err);
                    }
                }
            }
        }
        
        showNotification(`✅ Import ZIP thành công! ${stats.vocabularyCount || 0} từ vựng, ${stats.imageCount || 0} ảnh, ${stats.videoCount || 0} video`, 'success');
        
        // Refresh bảng từ vựng
        setTimeout(() => {
            renderNoteTable();
        }, 500);
        
    } catch (error) {
        console.error('Import ZIP error:', error);
        showNotification(`❌ Lỗi import ZIP: ${error.message}`, 'error');
    }
}

// Import từ file JSON format cũ (backward compatibility)
async function importFromJson(file) {
    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            showNotification('Đang xử lý file JSON...', 'info');
            
            const cacheData = JSON.parse(e.target.result);
            
            if (!cacheData.vocabularyNotes && !cacheData.vocabularyColumns) {
                throw new Error('File JSON không đúng định dạng!');
            }
            
            // Hiển thị thông tin file
            const version = cacheData.version || '1.0';
            const stats = cacheData.dataStats || {};
            let confirmMessage = `Import dữ liệu từ JSON (version ${version})?\n`;
            confirmMessage += `- ${stats.vocabularyCount || cacheData.vocabularyNotes?.length || 0} từ vựng\n`;
            confirmMessage += `- ${stats.imageCount || Object.keys(cacheData.imageData || {}).length} ảnh\n`;
            if (version === '2.0') {
                confirmMessage += `- ${stats.videoCount || Object.keys(cacheData.videoData || {}).length} video\n`;
            }
            confirmMessage += '\nDữ liệu hiện tại sẽ bị ghi đè!';
            
            if (confirm(confirmMessage)) {
                // Import vocabulary data
                if (cacheData.vocabularyNotes) {
                    await window.saveVocabularyNotesToDB(cacheData.vocabularyNotes);
                }
                if (cacheData.vocabularyColumns) {
                    localStorage.setItem('vocabularyColumns', JSON.stringify(cacheData.vocabularyColumns));
                }
                
                // Import settings
                if (cacheData.subtitlePreset) {
                    localStorage.setItem('subtitle_preset', JSON.stringify(cacheData.subtitlePreset));
                }
                if (cacheData.noteSheetPosition) {
                    localStorage.setItem('notesheet_position', JSON.stringify(cacheData.noteSheetPosition));
                }
                if (cacheData.flashcardData) {
                    localStorage.setItem('flashcardResizePosition', JSON.stringify(cacheData.flashcardData));
                }
                if (cacheData.flashcardColumns) {
                    localStorage.setItem('flashcardDisplayColumns', JSON.stringify(cacheData.flashcardColumns));
                }
                
                // Import images
                if (cacheData.imageData) {
                    Object.keys(cacheData.imageData).forEach(key => {
                        localStorage.setItem(key, cacheData.imageData[key]);
                    });
                }
                
                // Import videos (for v2.0 JSON format)
                if (cacheData.videoData && Object.keys(cacheData.videoData).length > 0) {
                    try {
                        if (!videoStorageDB) await initVideoStorage();
                        
                        const transaction = videoStorageDB.transaction(['videos'], 'readwrite');
                        const store = transaction.objectStore('videos');
                        await new Promise((resolve, reject) => {
                            const clearRequest = store.clear();
                            clearRequest.onsuccess = () => resolve();
                            clearRequest.onerror = () => reject(clearRequest.error);
                        });
                        
                        for (const [videoKey, videoInfo] of Object.entries(cacheData.videoData)) {
                            try {
                                const blob = base64ToBlob(videoInfo.base64Data, videoInfo.metadata.type);
                                const videoRecord = {
                                    noteId: videoInfo.metadata.noteId,
                                    videoBlob: blob,
                                    timestamp: videoInfo.metadata.timestamp,
                                    duration: videoInfo.metadata.duration
                                };
                                
                                await new Promise((resolve, reject) => {
                                    const addRequest = store.add(videoRecord);
                                    addRequest.onsuccess = () => resolve();
                                    addRequest.onerror = () => reject(addRequest.error);
                                });
                            } catch (videoError) {
                                console.warn(`Không thể import video ${videoKey}:`, videoError);
                            }
                        }
                    } catch (error) {
                        console.error('Lỗi import video:', error);
                        showNotification('Import thành công nhưng có lỗi với video', 'warning');
                    }
                }
                
                const importedStats = cacheData.dataStats || {};
                showNotification(`✅ Import JSON thành công! ${importedStats.vocabularyCount || cacheData.vocabularyNotes?.length || 0} từ vựng, ${importedStats.imageCount || Object.keys(cacheData.imageData || {}).length} ảnh, ${importedStats.videoCount || Object.keys(cacheData.videoData || {}).length} video`, 'success');
                
                // Refresh bảng từ vựng
                setTimeout(() => {
                    renderNoteTable();
                }, 500);
            }
        } catch (error) {
            console.error('Import JSON error:', error);
            showNotification(`❌ Lỗi import JSON: ${error.message}`, 'error');
        }
    };
    reader.readAsText(file);
}

// Helper function to convert blob to base64
function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
}

// Helper function to convert base64 to blob
function base64ToBlob(base64Data, contentType = '') {
    const byteCharacters = atob(base64Data.split(',')[1]);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    return new Blob([byteArray], { type: contentType });
}

// Hiện thông báo
function showNotification(message, type) {
    const notification = document.createElement('div');
    notification.textContent = message;
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: ${type === 'success' ? '#4caf50' : '#f44336'};
        color: white;
        padding: 12px 20px;
        border-radius: 4px;
        z-index: 10000;
        font-family: Arial, sans-serif;
        font-size: 14px;
        box-shadow: 0 2px 8px rgba(0,0,0,0.3);
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        if (document.body.contains(notification)) {
            document.body.removeChild(notification);
        }
    }, 3000);
}

// Save and load note sheet position
function saveNoteSheetPosition(position) {
    localStorage.setItem('notesheet_position', JSON.stringify(position));
}

function loadNoteSheetPosition() {
    try {
        return JSON.parse(localStorage.getItem('notesheet_position')) || { 
            top: '50%', 
            left: '50%', 
            width: '800px',
            height: '600px',
            transform: 'translate(-50%, -50%)' 
        };
    } catch (e) {
        return { 
            top: '50%', 
            left: '50%', 
            width: '800px',
            height: '600px',
            transform: 'translate(-50%, -50%)' 
        };
    }
}

// Create button helper - optimized for better performance
function btn(txt, top, right, id) {
    let b = document.createElement('button');
    b.textContent = txt;
    b.id = id;
    
    // Use CSS class for better performance instead of inline styles
    b.className = 'cheemsubs-control-btn';
    
    // Only set essential positioning styles inline
    b.style.cssText = `
        position: fixed;
        top: ${top}px;
        right: ${right}px;
        z-index: 999999999;
        font-size: 16px;
        background: rgba(0,0,0,0.7);
        color: white;
        border: none;
        padding: 4px 6px;
        border-radius: 6px;
        pointer-events: auto;
        cursor: pointer;
        visibility: visible;
        opacity: 1;
        transition: opacity 0.1s ease, background-color 0.1s ease;
        user-select: none;
        -webkit-user-select: none;
    `;
    
    document.body.appendChild(b);
    return b;
}

// Create image button helper for PNG icons with optimized loading
function createImageBtn(imagePath, top, right, id) {
    let b = document.createElement('button');
    b.id = id;
    
    // Create image element with cached URL for better performance
    let img = document.createElement('img');
    img.src = getCachedImageURL(imagePath);
    img.style.cssText = `
        width: 20px;
        height: 20px;
        pointer-events: none;
        display: block;
    `;
    
    // Add loading attribute for better performance
    img.loading = 'eager';
    img.decoding = 'sync';
    
    // Add error handling to retry image loading
    img.onerror = function() {
        console.warn('Image failed to load:', imagePath);
        setTimeout(() => {
            this.src = chrome.runtime.getURL(imagePath);
        }, 100);
    };
    
    // Ensure image is visible and loaded
    img.onload = function() {
        this.style.opacity = '1';
    };
    
    b.appendChild(img);
    
    b.style.cssText = `
        position: fixed;
        top: ${top}px;
        right: ${right}px;
        z-index: 999999999;
        background: transparent;
        border: none;
        padding: 4px 6px;
        border-radius: 6px;
        pointer-events: auto;
        cursor: pointer;
        visibility: visible;
        opacity: 1;
        transition: opacity 0.1s ease, background-color 0.1s ease;
        user-select: none;
        -webkit-user-select: none;
        touch-action: manipulation;
        will-change: opacity;
    `;
    
    // Add performance optimization for touch devices with debouncing
    let touchTimeout;
    b.addEventListener('touchstart', function(e) {
        e.preventDefault();
        clearTimeout(touchTimeout);
        this.style.opacity = '0.7';
    }, { passive: false });
    
    b.addEventListener('touchend', function(e) {
        e.preventDefault();
        clearTimeout(touchTimeout);
        touchTimeout = setTimeout(() => {
            this.style.opacity = '1';
        }, 50);
    }, { passive: false });
    
    // Debounced click handler to prevent rapid clicks
    let clickTimeout;
    const originalAddEventListener = b.addEventListener;
    b.addEventListener = function(type, listener, options) {
        if (type === 'click') {
            const debouncedListener = function(e) {
                clearTimeout(clickTimeout);
                clickTimeout = setTimeout(() => listener.call(this, e), 100);
            };
            originalAddEventListener.call(this, type, debouncedListener, options);
        } else {
            originalAddEventListener.call(this, type, listener, options);
        }
    };
    
    // Don't auto-append - let the caller decide where to place the button
    return b;
}

// Main subtitle display function
// Hiển thị danh sách phụ đề với viền xanh cho phụ đề đang phát
function showSubtitle(subs, video) {
    video.style.zIndex = '0';
    document.documentElement.style.background = 'black';
    
    // Lưu mảng phụ đề vào biến toàn cục để sử dụng cho bookmark shortcuts
    window.cheemsubSubsArray = subs;
    window.cheemsubVideoElement = video;
    
    let idx = 0;
    let preset = loadPreset();
    let fontSize = preset.fontSize || 16;
    let timeOffset = preset.timeOffset || 0;
    let bottomPx = preset.bottomPx ?? (window.innerHeight / 2);
    let bgOpacity = preset.bgOpacity ?? 0.8;
    let outlineType = preset.outlineType || 'none';
    let outlineWidth = preset.outlineWidth || 0;
    let isBold = preset.isBold || false;
    let fontColor = preset.fontColor || "#ffffff";
    let fontFamily = preset.fontFamily || "sans-serif";
    let lineHeight = preset.lineHeight || 0.7;
    
    // Create a controller object that can be accessed globally
    const subtitleController = {
        updateOffset: function(newOffset) {
            timeOffset = newOffset;
            // Update the display if there's an offset display element
            const offsetDisplay = document.getElementById('offsetDisplay');
            if (offsetDisplay) {
                offsetDisplay.textContent = `${timeOffset.toFixed(1)}s`;
            }
            const offsetInput = document.getElementById('offsetInput');
            if (offsetInput) {
                offsetInput.value = timeOffset.toFixed(1);
            }
            // Also update the preset
            preset.timeOffset = timeOffset;
            savePreset(preset);
        },
        getOffset: function() {
            return timeOffset;
        }
    };
    
    // Make the controller accessible globally
    window.activeSubtitleController = subtitleController;
    
    loadFontIfNeeded(fontFamily);
    
    // Create UI elements
    const wrapper = document.createElement('div');
    const subtitleBox = document.createElement('div');
    const textDiv = document.createElement('div');
    const controlsBox = document.createElement('div');
    const settings = document.createElement('div');

    // ========== SUBTITLE LIST FOR SYNC ===========
    // Tạo danh sách phụ đề để chỉnh sync (nếu chưa có)
    let subtitleListDiv = document.getElementById('cheemsubs-subtitle-list');
    if (!subtitleListDiv) {
        subtitleListDiv = document.createElement('div');
        subtitleListDiv.id = 'cheemsubs-subtitle-list';
        document.body.appendChild(subtitleListDiv);
    }
    subtitleListDiv.innerHTML = '';
    subtitleListDiv.style.cssText = `
        position: fixed;
        left: 50px;
        bottom: 60px;
        max-height: 70vh;
        width: 450px;
        overflow-y: auto;
        scroll-behavior: auto;
        contain: content;
        content-visibility: auto;
        background: rgba(0,0,0,0.92);
        color: #fff;
        z-index: 2147483647;
        border-radius: 10px;
        box-shadow: 0 2px 16px rgba(0,0,0,0.4);
        font-size: 15px;
        font-family: Arial, sans-serif;
        padding: 0 0 8px 0;
        visibility: hidden;
        opacity: 0;
        pointer-events: none;
        transition: opacity 120ms ease;
        transform: translateZ(0);
        display: flex;
        flex-direction: column;
    `;

    // Thêm CSS cho dòng đang phát
    if (!document.getElementById('cheemsubs-subtitle-active-style')) {
        const style = document.createElement('style');
        style.id = 'cheemsubs-subtitle-active-style';
        style.textContent = `
            .cheemsubs-sub-active {
                border: 2.5px solid #1ec0ff !important;
                border-radius: 7px;
                background: rgba(30,192,255,0.10) !important;
                box-shadow: 0 0 0 2px #1ec0ff33;
            }
            .cheemsubs-sub-row {
                padding: 7px 12px;
                margin: 2px 0;
                cursor: pointer;
                transition: background 0.12s, border 0.12s;
                will-change: background, border;
            }
            .cheemsubs-sub-row:hover {
                background: rgba(30,192,255,0.18);
            }
            /* Click-selected row: green background */
            .cheemsubs-sub-selected {
                background: rgba(76, 175, 80, 0.22) !important; /* #4CAF50 */
                border-color: rgba(76, 175, 80, 0.6) !important;
                box-shadow: 0 0 0 2px rgba(76,175,80,0.18);
            }
        `;
        document.head.appendChild(style);
    }

    // ===== Hiệu năng: build list một lần, chỉ update highlight khi timeupdate =====
    let subtitleRows = [];
    let normalizedSubs = [];
    let listBuilt = false; // true when virtualization structure is initialized
    let lastActiveIndex = -1;
    let lastActiveEl = null;
    let rAFScheduled = false;
    let isSubtitleListVisible = false;
    // Settings panel list state
    let subtitlePanelRows = [];
    let subtitlePanelBuilt = false;
    let lastPanelActiveIndex = -1;
    
    // Thêm CSS cho phụ đề được định dạng trong bookmark list
    const rubyStyle = document.createElement('style');
    rubyStyle.textContent = `
        #cheemsub-bookmarks-content ruby {
            position: relative;
            display: inline-flex;
            flex-direction: column;
            align-items: center;
            margin: 0 1px;
            text-align: center;
        }
        #cheemsub-bookmarks-content rt {
            font-size: 10px;
            line-height: 1;
            text-align: center;
            color: #aaa;
            user-select: none;
        }
    `;
    document.head.appendChild(rubyStyle);
    // Virtualization state for floating list
    let clickDelegationBound = false;
    let virtualInitialized = false;
    let avgRowHeight = 40; // will be refined after first render
    let overscan = 8;
    let currentStart = 0;
    let currentEnd = -1;
    let itemsContainer = null;
    let spacerTop = null;
    let spacerBottom = null;
    let totalHeight = 0;
    // Virtual list performance state
    let itemsPool = [];
    let measuredRowHeight = false;
    let isUserScrolling = false;
    let scrollIdleTimer = null;
    let selectedRowIndex = -1; // click-selected row in floating list

    // Helper: ensure pool size, reuse nodes to avoid churn
    function ensurePoolSize(requiredSize) {
        if (!itemsContainer) return;
        const deficit = requiredSize - itemsPool.length;
        if (deficit > 0) {
            const frag = document.createDocumentFragment();
            for (let i = 0; i < deficit; i++) {
                const row = document.createElement('div');
                row.className = 'cheemsubs-sub-row';
                row.style.whiteSpace = 'pre-wrap';
                row.style.userSelect = 'none';
                row.style.contain = 'content';
                row.style.willChange = 'transform';
                itemsPool.push(row);
                frag.appendChild(row);
            }
            itemsContainer.appendChild(frag);
        }
    }

    // Chuẩn hoá mảng phụ đề (chỉ làm 1 lần) để dùng chung cho cả hai list
    function ensureNormalizedSubs() {
        if (normalizedSubs && normalizedSubs.length) return;
        
        // Use window.cheemsubSubsArray if it's been updated by import
        const sourceArray = window.cheemsubSubsArray || subs;
        
        normalizedSubs = sourceArray.map((sub, i) => {
            const startRaw = sub.start ?? sub.startTime ?? sub.t1 ?? sub.begin ?? sub.start_sec ?? (typeof sub.startMS === 'number' ? sub.startMS / 1000 : undefined) ?? 0;
            const endRaw = sub.end ?? sub.endTime ?? sub.t2 ?? sub.finish ?? sub.end_sec ?? (typeof sub.endMS === 'number' ? sub.endMS / 1000 : undefined) ?? (Number(startRaw) + 2);
            const start = Number.parseFloat(startRaw) || 0;
            const end = Number.parseFloat(endRaw) || (start + 2);
            const text = (sub.text || sub.content || sub.line || '').toString();
            return { start, end, text, idx: i };
        }).sort((a, b) => a.start - b.start);
    }

    // Chuẩn hoá dữ liệu phụ đề và build DOM 1 lần
    function buildSubtitleList() {
        if (virtualInitialized) return;
        ensureNormalizedSubs();

        // Prepare container and virtualization wrappers
        subtitleListDiv.innerHTML = '';

        // Add export/import buttons at the top of the subtitle list
        const controlsBar = document.createElement('div');
        controlsBar.style.cssText = `
            display: flex;
            justify-content: space-between;
            padding: 8px 12px;
            background: rgba(40, 40, 40, 0.9);
            border-radius: 6px 6px 0 0;
            border-bottom: 1px solid rgba(255, 255, 255, 0.1);
            margin-bottom: 8px;
        `;

        const title = document.createElement('div');
        title.textContent = 'Subtitles List';
        title.style.cssText = `
            color: white;
            font-weight: bold;
            font-size: 14px;
            display: flex;
            align-items: center;
        `;

        const buttonsContainer = document.createElement('div');
        buttonsContainer.style.cssText = `
            display: flex;
            gap: 8px;
        `;

        const exportButton = document.createElement('button');
        exportButton.textContent = 'Export JSON';
        exportButton.style.cssText = `
            background: #2196F3;
            color: white;
            border: none;
            border-radius: 4px;
            padding: 4px 8px;
            font-size: 12px;
            cursor: pointer;
        `;
        exportButton.onclick = exportSubtitleListToJSON;

        const importButton = document.createElement('button');
        importButton.textContent = 'Import JSON';
        importButton.style.cssText = `
            background: #4CAF50;
            color: white;
            border: none;
            border-radius: 4px;
            padding: 4px 8px;
            font-size: 12px;
            cursor: pointer;
        `;
        importButton.onclick = importSubtitleListFromJSON;

        buttonsContainer.appendChild(exportButton);
        buttonsContainer.appendChild(importButton);
        controlsBar.appendChild(title);
        controlsBar.appendChild(buttonsContainer);
        subtitleListDiv.appendChild(controlsBar);

        const wrapper = document.createElement('div');
        wrapper.style.position = 'relative';
        wrapper.style.width = '100%';

        spacerTop = document.createElement('div');
        itemsContainer = document.createElement('div');
        spacerBottom = document.createElement('div');

        wrapper.appendChild(spacerTop);
        wrapper.appendChild(itemsContainer);
        wrapper.appendChild(spacerBottom);
        subtitleListDiv.appendChild(wrapper);

        totalHeight = normalizedSubs.length * avgRowHeight;
        spacerTop.style.height = '0px';
        spacerBottom.style.height = Math.max(0, totalHeight) + 'px';

        // Event delegation for row clicks
        if (!clickDelegationBound) {
            subtitleListDiv.addEventListener('click', (e) => {
                const row = e.target.closest ? e.target.closest('.cheemsubs-sub-row') : null;
                if (!row) return;
                const i = parseInt(row.dataset.index || '-1', 10);
                if (isNaN(i) || i < 0 || i >= normalizedSubs.length) return;
                const item = normalizedSubs[i];

                // Update selection highlight (green)
                selectedRowIndex = i;
                if (itemsContainer) {
                    const children = itemsContainer.children;
                    for (let k = 0; k < children.length; k++) {
                        const el = children[k];
                        if (!el) continue;
                        if (parseInt(el.dataset.index || '-1', 10) === i) el.classList.add('cheemsubs-sub-selected');
                        else el.classList.remove('cheemsubs-sub-selected');
                    }
                }

                video.currentTime = Math.max(0, item.start + 0.01 - (timeOffset || 0));
                video.play();
            });
            clickDelegationBound = true;
        }

        // Scroll handler (rAF + idle debounce)
        let scrollingRAF = null;
        const onScroll = () => {
            isUserScrolling = true;
            if (scrollIdleTimer) clearTimeout(scrollIdleTimer);
            scrollIdleTimer = setTimeout(() => { isUserScrolling = false; }, 80);
            if (scrollingRAF) return;
            scrollingRAF = requestAnimationFrame(() => {
                scrollingRAF = null;
                const startIdx = Math.max(0, Math.floor(subtitleListDiv.scrollTop / avgRowHeight) - overscan);
                renderVirtualWindow(startIdx);
            });
        };
        subtitleListDiv.addEventListener('scroll', onScroll, { passive: true });

        virtualInitialized = true;
        listBuilt = true;
        // Initial render around current active index if available
        const adjustedNow = (video.currentTime || 0) + (timeOffset || 0);
        const actIdx = findActiveIndex(adjustedNow);
        const initialStart = Math.max(0, (actIdx >= 0 ? actIdx : 0) - overscan);
        // Set scrollTop so the active row is near the middle
        if (actIdx >= 0) {
            const targetTop = Math.max(0, actIdx * avgRowHeight - Math.floor(subtitleListDiv.clientHeight / 2));
            subtitleListDiv.scrollTop = targetTop;
        }
    // Pre-allocate pool for initial view
    ensurePoolSize(Math.ceil(subtitleListDiv.clientHeight / avgRowHeight) + overscan * 2);
    renderVirtualWindow(initialStart);
    }

    function renderVirtualWindow(startIndex) {
        if (!virtualInitialized) return;
    const viewportCount = Math.ceil(subtitleListDiv.clientHeight / avgRowHeight) + overscan * 2;
    const endIndex = Math.min(normalizedSubs.length, startIndex + viewportCount);
        if (startIndex === currentStart && endIndex === currentEnd) return;
        currentStart = startIndex;
        currentEnd = endIndex;

        // Ensure pool has enough rows
    const viewSize = endIndex - startIndex;
    ensurePoolSize(viewSize);

        // Update spacers (only when indices change)
        const topH = startIndex * avgRowHeight;
        const bottomH = Math.max(0, (normalizedSubs.length - endIndex) * avgRowHeight);
        spacerTop.style.height = topH + 'px';
        spacerBottom.style.height = bottomH + 'px';

        // Bind data to pooled rows (avoid innerHTML churn)
        // Ensure container styles are optimal
        if (itemsContainer && !itemsContainer.style.contain) {
            itemsContainer.style.contain = 'content';
            itemsContainer.style.willChange = 'transform';
        }

        for (let i = 0; i < viewSize; i++) {
            const row = itemsPool[i];
            const dataIdx = startIndex + i;
            const item = normalizedSubs[dataIdx];
            if (!row) continue;
            // Make sure visible
            if (row.style.display === 'none') row.style.display = '';
            // Update dataset and text only when changed
            if (row.dataset.index !== String(dataIdx)) {
                row.dataset.index = String(dataIdx);
                const cleanText = item.text.replace(/<[^>]+>/g, '').trim();
                // Use textContent; avoid innerHTML cost
                row.textContent = `${cleanText}\n[${formatTime(item.start)} - ${formatTime(item.end)}]`;
            }
            // Active state toggle
            if (dataIdx === lastActiveIndex) {
                if (!row.classList.contains('cheemsubs-sub-active')) row.classList.add('cheemsubs-sub-active');
            } else if (row.classList.contains('cheemsubs-sub-active')) {
                row.classList.remove('cheemsubs-sub-active');
            }
            // Selected state toggle (green)
            if (dataIdx === selectedRowIndex) row.classList.add('cheemsubs-sub-selected');
            else row.classList.remove('cheemsubs-sub-selected');
        }

        // Hide any extra pooled rows if pool > viewSize (keep DOM small visually)
    for (let i = viewSize; i < itemsPool.length; i++) {
            const row = itemsPool[i];
            if (row) {
                row.dataset.index = '';
                row.textContent = '';
                row.style.display = 'none';
        row.classList.remove('cheemsubs-sub-selected');
            }
        }

        // Refine avgRowHeight after first render
        if (!measuredRowHeight && itemsContainer.firstChild) {
            const rect = itemsContainer.firstChild.getBoundingClientRect();
            if (rect && rect.height && Math.abs(rect.height - avgRowHeight) > 2) {
                avgRowHeight = rect.height;
                totalHeight = normalizedSubs.length * avgRowHeight;
                // Re-render with updated height to avoid drift
                const startIdx = Math.max(0, Math.floor(subtitleListDiv.scrollTop / avgRowHeight) - overscan);
                renderVirtualWindow(startIdx);
            } else if (rect && rect.height) {
                measuredRowHeight = true;
            }
        }
    }

    // Binary search để tìm index theo thời gian
    function findActiveIndex(t) {
        let lo = 0, hi = normalizedSubs.length - 1, ans = -1;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (normalizedSubs[mid].start <= t) { ans = mid; lo = mid + 1; } else { hi = mid - 1; }
        }
        if (ans === -1) return -1;
        const cand = normalizedSubs[ans];
        return (t < cand.end + 0.05) ? ans : -1; // 50ms tolerance
    }

    function updateActiveRow(currentTime) {
    if (!listBuilt || !isSubtitleListVisible) return;
        const adjustedNow = (currentTime || 0) + (timeOffset || 0);
        const idx = findActiveIndex(adjustedNow);
        if (idx === lastActiveIndex) return;

        // Ensure target row is visible; if not, scroll to it
        if (idx >= 0) {
            const rowTop = idx * avgRowHeight;
            const rowBottom = rowTop + avgRowHeight;
            const top = subtitleListDiv.scrollTop;
            const bottom = top + subtitleListDiv.clientHeight;
            if (!isUserScrolling && (rowTop < top || rowBottom > bottom)) {
                const targetTop = Math.max(0, rowTop - Math.floor(subtitleListDiv.clientHeight / 2));
                // Avoid smooth behavior to prevent jank while playing
                subtitleListDiv.scrollTop = targetTop;
            }
        }

        // Update highlight within current rendered window
        if (itemsContainer) {
            if (lastActiveEl) lastActiveEl.classList.remove('cheemsubs-sub-active');
            lastActiveEl = null;
            if (idx >= 0 && currentStart >= 0) {
                const offset = idx - currentStart;
                const children = itemsContainer.children;
                if (offset >= 0 && offset < children.length) {
                    const el = children[offset];
                    if (el && parseInt(el.dataset.index || '-1', 10) === idx) {
                        el.classList.add('cheemsubs-sub-active');
                        lastActiveEl = el;
                    } else {
                        // fallback: linear check (rare)
                        for (let i = 0; i < children.length; i++) {
                            const c = children[i];
                            if (parseInt(c.dataset.index || '-1', 10) === idx) {
                                c.classList.add('cheemsubs-sub-active');
                                lastActiveEl = c;
                                break;
                            }
                        }
                    }
                }
            }
        }
        lastActiveIndex = idx;
    }

    // Hàm format thời gian mm:ss
    function formatTime(sec) {
        sec = Math.max(0, Math.floor(sec));
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }

    // Prebuild virtualization on idle to make first open instant
    if (!virtualInitialized) {
        const idleCb = () => { try { buildSubtitleList(); } catch (_) {} };
        if ('requestIdleCallback' in window) {
            requestIdleCallback(idleCb, { timeout: 500 });
        } else {
            setTimeout(idleCb, 200);
        }
    }

    function toggleSubtitleList(show) {
        if (show) {
            if (!virtualInitialized) buildSubtitleList();
            subtitleListDiv.style.visibility = 'visible';
            subtitleListDiv.style.pointerEvents = 'auto';
            subtitleListDiv.style.opacity = '1';
            isSubtitleListVisible = true;
            requestAnimationFrame(() => updateActiveRow(video.currentTime));
        } else {
            subtitleListDiv.style.opacity = '0';
            subtitleListDiv.style.pointerEvents = 'none';
            isSubtitleListVisible = false;
            setTimeout(() => { if (!isSubtitleListVisible) subtitleListDiv.style.visibility = 'hidden'; }, 140);
        }
    }

    // Functions for exporting and importing subtitles
    function exportSubtitleListToJSON() {
        if (!normalizedSubs || normalizedSubs.length === 0) {
            showNotification('No subtitles to export', 'error');
            return;
        }

        // Prepare data for export (normalize with proper formatting)
        const exportData = normalizedSubs.map(sub => ({
            start: sub.start,
            end: sub.end,
            text: sub.text,
            offset: window.timeOffset || 0
        }));

        // Create JSON file and trigger download
        const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(exportData, null, 2));
        const downloadAnchorNode = document.createElement('a');
        
        // Create filename based on current page URL
        const urlParts = window.location.pathname.split('/');
        const filename = window.location.hostname + '_' + urlParts[urlParts.length - 1] + '.json';
        
        downloadAnchorNode.setAttribute("href", dataStr);
        downloadAnchorNode.setAttribute("download", filename);
        document.body.appendChild(downloadAnchorNode);
        downloadAnchorNode.click();
        downloadAnchorNode.remove();
        
        showNotification('Subtitles exported successfully', 'success');
    }

    function importSubtitleListFromJSON() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        
        input.onchange = async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            
            try {
                const text = await file.text();
                const importedSubs = JSON.parse(text);
                
                // Validate imported data
                if (!Array.isArray(importedSubs) || importedSubs.length === 0) {
                    throw new Error('Invalid subtitle format');
                }
                
                // Check if it has the expected properties
                const firstSub = importedSubs[0];
                if (!('start' in firstSub) || !('end' in firstSub) || !('text' in firstSub)) {
                    throw new Error('Invalid subtitle format: missing required fields');
                }

                // Apply to current subtitles
                window.cheemsubSubsArray = importedSubs;
                normalizedSubs = [];
                virtualInitialized = false;
                
                // If there's an offset specified in the JSON, apply it
                if ('offset' in firstSub) {
                    window.timeOffset = firstSub.offset;
                    if (window.activeSubtitleController) {
                        window.activeSubtitleController.updateOffset(firstSub.offset);
                    }
                }
                
                // Rebuild the subtitle list
                buildSubtitleList();
                
                // Update the display if video is playing
                if (video) {
                    requestAnimationFrame(() => updateActiveRow(video.currentTime));
                }
                
                showNotification(`Imported ${importedSubs.length} subtitles successfully`, 'success');
            } catch (error) {
                console.error('Error importing subtitles:', error);
                showNotification('Failed to import subtitles: ' + error.message, 'error');
            }
        };
        
        input.click();
    }

    // Toggle hiển thị danh sách phụ đề khi bấm phím S
    document.addEventListener('keydown', function(e) {
        if (e.key === 's' && !e.ctrlKey && !e.altKey && !e.metaKey) {
            toggleSubtitleList(!isSubtitleListVisible);
        }
    });

    // Cập nhật highlight theo thời gian, giới hạn bằng rAF cho mượt
    video.addEventListener('timeupdate', function() {
        // Only schedule one rAF per timeupdate tick
        if (rAFScheduled) return;
        rAFScheduled = true;
        requestAnimationFrame(() => {
            rAFScheduled = false;
            // Update floating list if visible
            if (isSubtitleListVisible) {
                updateActiveRow(video.currentTime);
            }
            // Update settings panel list if visible
            const panel = document.getElementById('subtitleListPanel');
            if (panel && panel.style.display !== 'none') {
                updatePanelActiveRow(video.currentTime);
            }
        });
    });

    // Tạo các phần tử cho thanh timeline (khôi phục)
    const timelineContainer = document.createElement('div');
    const timelineBar = document.createElement('div');
    const timelineProgress = document.createElement('div');
    const timelineHandle = document.createElement('div');
    const timeDisplay = document.createElement('div');
    const animationButton = document.createElement('div');
    const animationDropdown = document.createElement('div');
    const imageSelectButton = document.createElement('div');
    const imageSelectDropdown = document.createElement('div');

    // ...existing code...
    
    // Setup timeline bar first (positioned at top-left)
    document.body.appendChild(timelineContainer);
    Object.assign(timelineContainer.style, {
        position: 'fixed',
        top: '8px',
        left: '8px',
        width: '450px', // Kéo dài từ 300px lên 450px
        height: '40px',
        zIndex: 2147483647,
        pointerEvents: 'auto',
        background: 'rgba(0, 0, 0, 0.8)',
        borderRadius: '8px',
        padding: '8px 12px',
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        backdropFilter: 'blur(5px)',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        overflow: 'visible' // Cho phép con chuột đè lên viền container
    });
    
    // Time display
    Object.assign(timeDisplay.style, {
        color: 'white',
        fontSize: '12px',
        fontFamily: 'monospace',
        minWidth: '80px',
        textAlign: 'center',
        fontWeight: '500'
    });
    timeDisplay.textContent = '00:00 / 00:00';
    
    // Timeline bar container
    Object.assign(timelineBar.style, {
        flex: '1',
        height: '6px',
        background: 'rgba(255, 255, 255, 0.2)',
        borderRadius: '3px',
        position: 'relative',
        cursor: 'pointer',
        overflow: 'visible' // Cho phép ảnh con chuột đè lên viền
    });
    
    // Timeline progress
    Object.assign(timelineProgress.style, {
        height: '100%',
        background: '#ff6600', // Màu cam đơn giản
        borderRadius: '3px',
        width: '0%',
        transition: 'width 0.1s ease',
        position: 'relative'
    });
    
    // Timeline handle - Create hamster image instead of white dot
    const hamsterImg = document.createElement('img');
    hamsterImg.src = getCachedImageURL('stickers/time.png');
    hamsterImg.style.width = '50px';
    hamsterImg.style.height = '50px';
    hamsterImg.style.objectFit = 'contain';
    hamsterImg.style.pointerEvents = 'none';
    hamsterImg.style.display = 'block';
    hamsterImg.style.border = '2px solid red'; // Debug border to see if image is there
    
    // Add CSS animations for all hamster effects
    const allAnimationKeyframes = `
        @keyframes hamster-shake-light {
            0%, 100% { transform: translate(-50%, -50%) rotate(0deg); }
            10% { transform: translate(-50%, -50%) rotate(-1deg) translateX(1px); }
            20% { transform: translate(-50%, -50%) rotate(1deg) translateX(-1px); }
            30% { transform: translate(-50%, -50%) rotate(0deg) translateX(1px); }
            40% { transform: translate(-50%, -50%) rotate(1deg) translateX(-1px); }
            50% { transform: translate(-50%, -50%) rotate(-1deg) translateX(1px); }
            60% { transform: translate(-50%, -50%) rotate(0deg) translateX(-1px); }
            70% { transform: translate(-50%, -50%) rotate(-1deg) translateX(1px); }
            80% { transform: translate(-50%, -50%) rotate(1deg) translateX(-1px); }
            90% { transform: translate(-50%, -50%) rotate(0deg) translateX(1px); }
        }
        
        @keyframes hamster-spin {
            0% { transform: translate(-50%, -50%) rotate(0deg); }
            100% { transform: translate(-50%, -50%) rotate(360deg); }
        }
        
        @keyframes hamster-shake-continuous {
            0% { transform: translate(-50%, -50%) rotate(-15deg); }
            50% { transform: translate(-50%, -50%) rotate(15deg); }
            100% { transform: translate(-50%, -50%) rotate(-15deg); }
        }
        
        @keyframes hamster-bounce {
            0%, 100% { transform: translate(-50%, -50%) translateY(0px); }
            50% { transform: translate(-50%, -50%) translateY(-10px); }
        }
        
        @keyframes hamster-wobble {
            0% { transform: translate(-50%, -50%) rotate(0deg) scale(1); }
            15% { transform: translate(-50%, -50%) rotate(-5deg) scale(1.1); }
            30% { transform: translate(-50%, -50%) rotate(3deg) scale(0.9); }
            45% { transform: translate(-50%, -50%) rotate(-3deg) scale(1.05); }
            60% { transform: translate(-50%, -50%) rotate(2deg) scale(0.95); }
            75% { transform: translate(-50%, -50%) rotate(-1deg) scale(1.02); }
            100% { transform: translate(-50%, -50%) rotate(0deg) scale(1); }
        }
        
        @keyframes hamster-pulse {
            0%, 100% { transform: translate(-50%, -50%) scale(1); }
            50% { transform: translate(-50%, -50%) scale(1.3); }
        }
        
        @keyframes hamster-swing {
            0%, 100% { transform: translate(-50%, -50%) rotate(0deg); }
            20% { transform: translate(-50%, -50%) rotate(25deg); }
            40% { transform: translate(-50%, -50%) rotate(-20deg); }
            60% { transform: translate(-50%, -50%) rotate(15deg); }
            80% { transform: translate(-50%, -50%) rotate(-10deg); }
        }
        
        @keyframes hamster-crazy-spin {
            0% { transform: translate(-50%, -50%) rotate(0deg) scale(1); }
            25% { transform: translate(-50%, -50%) rotate(90deg) scale(1.2); }
            50% { transform: translate(-50%, -50%) rotate(180deg) scale(0.8); }
            75% { transform: translate(-50%, -50%) rotate(270deg) scale(1.1); }
            100% { transform: translate(-50%, -50%) rotate(360deg) scale(1); }
        }
        
        @keyframes hamster-dance {
            0% { transform: translate(-50%, -50%) rotate(0deg) translateX(0px); }
            10% { transform: translate(-50%, -50%) rotate(10deg) translateX(2px); }
            20% { transform: translate(-50%, -50%) rotate(-8deg) translateX(-2px); }
            30% { transform: translate(-50%, -50%) rotate(12deg) translateX(3px); }
            40% { transform: translate(-50%, -50%) rotate(-10deg) translateX(-1px); }
            50% { transform: translate(-50%, -50%) rotate(8deg) translateX(2px); }
            60% { transform: translate(-50%, -50%) rotate(-6deg) translateX(-3px); }
            70% { transform: translate(-50%, -50%) rotate(4deg) translateX(1px); }
            80% { transform: translate(-50%, -50%) rotate(-2deg) translateX(-1px); }
            90% { transform: translate(-50%, -50%) rotate(2deg) translateX(1px); }
            100% { transform: translate(-50%, -50%) rotate(0deg) translateX(0px); }
        }
        
        @keyframes hamster-zigzag {
            0%, 100% { transform: translate(-50%, -50%) translateX(0px) translateY(0px); }
            25% { transform: translate(-50%, -50%) translateX(5px) translateY(-3px); }
            50% { transform: translate(-50%, -50%) translateX(-3px) translateY(3px); }
            75% { transform: translate(-50%, -50%) translateX(4px) translateY(-2px); }
        }
    `;
    
    // Add keyframes to document if not already exists
    if (!document.getElementById('hamster-all-animations-style')) {
        const style = document.createElement('style');
        style.id = 'hamster-all-animations-style';
        style.textContent = allAnimationKeyframes;
        document.head.appendChild(style);
    }
    
    // Animation options
    const animationOptions = {
        'shake-light': 'hamster-shake-light 2s ease-in-out infinite',
        'spin': 'hamster-spin 8s linear infinite', 
        'shake-continuous': 'hamster-shake-continuous 1.5s ease-in-out infinite',
        'bounce': 'hamster-bounce 1s ease-in-out infinite',
        'wobble': 'hamster-wobble 2.5s ease-in-out infinite',
        'pulse': 'hamster-pulse 1.2s ease-in-out infinite',
        'swing': 'hamster-swing 2s ease-in-out infinite',
        'crazy-spin': 'hamster-crazy-spin 1.5s ease-in-out infinite',
        'dance': 'hamster-dance 1.8s ease-in-out infinite',
        'zigzag': 'hamster-zigzag 1.3s ease-in-out infinite'
    };
    
    let currentAnimation = 'shake-continuous'; // Default animation
    
    // Apply default animation
    hamsterImg.style.position = 'absolute';
    hamsterImg.style.top = '50%';
    hamsterImg.style.left = '50%';
    hamsterImg.style.transform = 'translate(-50%, -50%)';
    hamsterImg.style.animation = animationOptions[currentAnimation];
    
    // Function to change animation
    function changeHamsterAnimation(animationType) {
        currentAnimation = animationType;
        hamsterImg.style.animation = animationOptions[animationType];
    }
    
    // Debug log
    console.log('Hamster image src:', hamsterImg.src);
    
    // Error handling for image loading
    hamsterImg.onerror = function() {
        console.error('Failed to load hamster image:', this.src);
        // Fallback to white circle if image fails
        timelineHandle.style.background = 'white';
        timelineHandle.style.borderRadius = '50%';
    };
    
    hamsterImg.onload = function() {
        console.log('Hamster image loaded successfully');
        // Remove debug border when image loads
        this.style.border = 'none';
    };
    
    Object.assign(timelineHandle.style, {
        position: 'absolute',
        top: '50%',
        right: '-25px',
        transform: 'translateY(-50%)',
        width: '50px',
        height: '50px',
        background: 'transparent',
        borderRadius: '0',
        cursor: 'grab',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'transform 0.2s ease',
        zIndex: '999999', // Tăng z-index cao hơn
        overflow: 'visible'
    });
    
    timelineHandle.appendChild(hamsterImg);
    
    // Hover effects for hamster
    timelineHandle.addEventListener('mouseenter', () => {
        timelineHandle.style.transform = 'translateY(-50%) scale(1.2)';
        hamsterImg.style.filter = 'brightness(1.2) drop-shadow(0 0 4px rgba(255, 255, 255, 0.8))';
    });
    
    timelineHandle.addEventListener('mouseleave', () => {
        timelineHandle.style.transform = 'translateY(-50%) scale(1)';
        hamsterImg.style.filter = 'none';
    });
    
    // Setup animation dropdown button
    Object.assign(animationButton.style, {
        width: '24px',
        height: '24px',
        background: 'rgba(255, 255, 255, 0.1)',
        borderRadius: '4px',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'background 0.2s ease',
        position: 'relative'
    });
    
    // Triangle icon (pointing down)
    animationButton.innerHTML = '<span style="color: white; font-size: 12px; transform: rotate(0deg); display: inline-block;">▼</span>';
    
    // Setup dropdown menu
    Object.assign(animationDropdown.style, {
        position: 'absolute',
        top: '100%',
        right: '0',
        background: 'rgba(0, 0, 0, 0.9)',
        borderRadius: '6px',
        padding: '8px 0',
        minWidth: '180px',
        maxHeight: '250px',
        overflowY: 'auto',
        display: 'none',
        zIndex: '999999',
        border: '1px solid rgba(255, 255, 255, 0.2)',
        backdropFilter: 'blur(10px)'
    });
    
    // Animation menu items
    const menuItems = [
        { key: 'shake-light', label: '🐹 Shake nhẹ' },
        { key: 'spin', label: '🌀 Spin 360°' },
        { key: 'shake-continuous', label: '⚡ Shake liên tục' },
        { key: 'bounce', label: '⬆️ Nhảy lên xuống' },
        { key: 'wobble', label: '🌊 Lắc lư' },
        { key: 'pulse', label: '💓 Đập thình thịch' },
        { key: 'swing', label: '🎪 Đu đưa' },
        { key: 'crazy-spin', label: '🌪️ Xoay điên cuồng' },
        { key: 'dance', label: '💃 Nhảy múa' },
        { key: 'zigzag', label: '⚡ Zic-zắc' }
    ];
    
    menuItems.forEach(item => {
        const menuItem = document.createElement('div');
        menuItem.textContent = item.label;
        Object.assign(menuItem.style, {
            padding: '8px 16px',
            color: 'white',
            cursor: 'pointer',
            fontSize: '12px',
            transition: 'background 0.2s ease'
        });
        
        if (item.key === currentAnimation) {
            menuItem.style.background = 'rgba(255, 102, 0, 0.3)'; // Highlight current
        }
        
        menuItem.addEventListener('mouseenter', () => {
            menuItem.style.background = 'rgba(255, 255, 255, 0.1)';
        });
        
        menuItem.addEventListener('mouseleave', () => {
            menuItem.style.background = item.key === currentAnimation ? 'rgba(255, 102, 0, 0.3)' : 'transparent';
        });
        
        menuItem.addEventListener('click', () => {
            // Update animation
            changeHamsterAnimation(item.key);
            
            // Update menu highlights
            animationDropdown.querySelectorAll('div').forEach(div => {
                div.style.background = 'transparent';
            });
            menuItem.style.background = 'rgba(255, 102, 0, 0.3)';
            
            // Hide dropdown
            animationDropdown.style.display = 'none';
            animationButton.querySelector('span').style.transform = 'rotate(0deg)';
        });
        
        animationDropdown.appendChild(menuItem);
    });
    
    // Toggle dropdown
    animationButton.addEventListener('click', (e) => {
        e.stopPropagation();
        const isVisible = animationDropdown.style.display === 'block';
        animationDropdown.style.display = isVisible ? 'none' : 'block';
        animationButton.querySelector('span').style.transform = isVisible ? 'rotate(0deg)' : 'rotate(180deg)';
    });
    
    // Close dropdown when clicking outside
    document.addEventListener('click', () => {
        animationDropdown.style.display = 'none';
        animationButton.querySelector('span').style.transform = 'rotate(0deg)';
        imageSelectDropdown.style.display = 'none';
    });
    
    // Button hover effects
    animationButton.addEventListener('mouseenter', () => {
        animationButton.style.background = 'rgba(255, 255, 255, 0.2)';
    });
    
    animationButton.addEventListener('mouseleave', () => {
        animationButton.style.background = 'rgba(255, 255, 255, 0.1)';
    });
    
    // Append dropdown to button
    animationButton.appendChild(animationDropdown);
    
    // Setup image select button
    Object.assign(imageSelectButton.style, {
        width: '24px',
        height: '24px',
        background: 'rgba(255, 255, 255, 0.1)',
        borderRadius: '4px',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'background 0.2s ease',
        position: 'relative'
    });
    
    // Image icon (using camera emoji)
    imageSelectButton.innerHTML = '<span style="color: white; font-size: 12px;">📷</span>';
    
    // Setup image dropdown menu
    Object.assign(imageSelectDropdown.style, {
        position: 'absolute',
        top: '100%',
        right: '0',
        background: 'rgba(0, 0, 0, 0.9)',
        borderRadius: '6px',
        padding: '8px',
        width: '300px',
        maxHeight: '250px',
        overflowY: 'auto',
        display: 'none',
        zIndex: '999999',
        border: '1px solid rgba(255, 255, 255, 0.2)',
        backdropFilter: 'blur(10px)',
        gridTemplateColumns: 'repeat(auto-fill, minmax(50px, 1fr))',
        gap: '6px'
    });
    
    // Function to get available images from time folder
    async function getAvailableTimeImages() {
        const knownImages = [
            'time.png', 'time2.png', 'time3.png', 'time4.png', 'time5.png',
            'time6.png', 'time7.png', 'time8.png', 'time9.png', 'time10.png', 'time11.png',
            'bokujou.png', 'canhatang.png', 'capy.png', 'chopper.png', 'cá voi.png',
            'enel.png', 'job_hitsujikai.png', 'luffy.png', 'nhìn hài.png', 'noah.png',
            'sanji.png', 'santa_tonakai_sori.png', 'saru_saruyama_boss.png',
            'undoukai_relay_white.png', 'usopp.png', 'wahle.png', 'zoro.png'
        ];
        
        // Check for additional images (time12.png to time50.png, etc.)
        const additionalNumbers = [];
        for (let i = 12; i <= 50; i++) {
            additionalNumbers.push(`time${i}.png`);
        }
        
        // Test which images actually exist
        const availableImages = [];
        
        for (const imageName of [...knownImages, ...additionalNumbers]) {
            try {
                const imageUrl = chrome.runtime.getURL(`time/${imageName}`);
                const response = await fetch(imageUrl, { method: 'HEAD' });
                if (response.ok) {
                    availableImages.push(imageName);
                }
            } catch (error) {
                // Image doesn't exist, skip it
            }
        }
        
        console.log('Available time images:', availableImages.length, availableImages);
        return availableImages;
    }
    
    let currentImagePath = 'stickers/time.png'; // Default image
    
    // Function to change hamster image
    function changeHamsterImage(imageName) {
        currentImagePath = `time/${imageName}`;
        hamsterImg.src = chrome.runtime.getURL(currentImagePath);
        console.log('Changed hamster image to:', currentImagePath);
    }
    
    // Function to create preview items
    async function createImagePreviewItems() {
        const timeImages = await getAvailableTimeImages();
        
        // Clear existing items
        imageSelectDropdown.innerHTML = '';
        
        timeImages.forEach((imageName, index) => {
        const imageItem = document.createElement('div');
        Object.assign(imageItem.style, {
            width: '50px',
            height: '50px',
            cursor: 'pointer',
            borderRadius: '4px',
            overflow: 'hidden',
            transition: 'transform 0.2s ease, border 0.2s ease',
            border: '2px solid transparent',
            background: 'rgba(255, 255, 255, 0.05)', // Debug background
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
        });
        
        const previewImg = document.createElement('img');
        // Try direct extension URL first
        previewImg.src = chrome.runtime.getURL(`time/${imageName}`);
        Object.assign(previewImg.style, {
            width: '46px',
            height: '46px',
            objectFit: 'contain',
            display: 'block'
        });
        
        // Debug image loading
        previewImg.onload = function() {
            console.log('Preview image loaded successfully:', imageName);
        };
        
        previewImg.onerror = function() {
            console.error('Failed to load preview image:', imageName, this.src);
            // Try getCachedImageURL as fallback
            this.src = getCachedImageURL(`time/${imageName}`);
            this.onerror = function() {
                // Final fallback: show colored box with first letter
                imageItem.innerHTML = `<div style="width: 46px; height: 46px; background: linear-gradient(45deg, #ff6600, #ff9933); display: flex; align-items: center; justify-content: center; font-size: 14px; color: white; font-weight: bold; border-radius: 4px;">${imageName.charAt(0).toUpperCase()}</div>`;
            };
        };
        
        // Highlight if current image (default time.png)
        if (imageName === 'time.png') {
            imageItem.style.border = '2px solid #ff6600';
        }
        
        // Mouse events
        imageItem.addEventListener('mouseenter', () => {
            imageItem.style.transform = 'scale(1.1)';
            if (!imageItem.style.borderColor.includes('255, 102, 0')) {
                imageItem.style.border = '2px solid rgba(255, 255, 255, 0.5)';
            }
        });
        
        imageItem.addEventListener('mouseleave', () => {
            imageItem.style.transform = 'scale(1)';
            if (!imageItem.style.borderColor.includes('255, 102, 0')) {
                imageItem.style.border = '2px solid transparent';
            }
        });
        
        imageItem.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            console.log('Clicked image:', imageName);
            
            // Update hamster image
            changeHamsterImage(imageName);
            
            // Update highlights - clear all first
            imageSelectDropdown.querySelectorAll('div').forEach(div => {
                div.style.border = '2px solid transparent';
            });
            // Then highlight selected
            imageItem.style.border = '2px solid #ff6600';
            
            // Hide dropdown
            imageSelectDropdown.style.display = 'none';
            
            console.log('Image selection completed for:', imageName);
        });
        
        imageItem.appendChild(previewImg);
        imageSelectDropdown.appendChild(imageItem);
        
        console.log('Created preview item', index + 1, 'for', imageName);
        });
        
        // Add refresh button at the end
        const refreshButton = document.createElement('div');
        Object.assign(refreshButton.style, {
            width: '50px',
            height: '50px',
            cursor: 'pointer',
            borderRadius: '4px',
            border: '2px dashed rgba(255, 255, 255, 0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(255, 255, 255, 0.05)',
            transition: 'all 0.2s ease'
        });
        refreshButton.innerHTML = '<span style="font-size: 20px;">🔄</span>';
        
        refreshButton.addEventListener('mouseenter', () => {
            refreshButton.style.transform = 'scale(1.1)';
            refreshButton.style.background = 'rgba(255, 255, 255, 0.1)';
        });
        
        refreshButton.addEventListener('mouseleave', () => {
            refreshButton.style.transform = 'scale(1)';
            refreshButton.style.background = 'rgba(255, 255, 255, 0.05)';
        });
        
        refreshButton.addEventListener('click', async (e) => {
            e.preventDefault();
            e.stopPropagation();
            console.log('Refreshing image list...');
            refreshButton.innerHTML = '<span style="font-size: 16px;">⏳</span>';
            await createImagePreviewItems();
            console.log('Image list refreshed!');
        });
        
        imageSelectDropdown.appendChild(refreshButton);
    }
    
    // Initialize image preview items
    createImagePreviewItems();
    
    // Set initial grid display property
    imageSelectDropdown.style.display = 'none';
    
    // Toggle image dropdown
    imageSelectButton.addEventListener('click', async (e) => {
        e.stopPropagation();
        const isVisible = imageSelectDropdown.style.display !== 'none';
        if (isVisible) {
            imageSelectDropdown.style.display = 'none';
        } else {
            // Load latest images when opening dropdown
            if (imageSelectDropdown.children.length === 0) {
                await createImagePreviewItems();
            }
            imageSelectDropdown.style.display = 'grid';
        }
        // Close animation dropdown if open
        animationDropdown.style.display = 'none';
        animationButton.querySelector('span').style.transform = 'rotate(0deg)';
    });
    
    // Image button hover effects
    imageSelectButton.addEventListener('mouseenter', () => {
        imageSelectButton.style.background = 'rgba(255, 255, 255, 0.2)';
    });
    
    imageSelectButton.addEventListener('mouseleave', () => {
        imageSelectButton.style.background = 'rgba(255, 255, 255, 0.1)';
    });
    
    // Append dropdown to button
    imageSelectButton.appendChild(imageSelectDropdown);
    
    // Assemble timeline
    timelineProgress.appendChild(timelineHandle);
    timelineBar.appendChild(timelineProgress);
    timelineContainer.appendChild(timeDisplay);
    timelineContainer.appendChild(timelineBar);
    timelineContainer.appendChild(animationButton);
    timelineContainer.appendChild(imageSelectButton);
    
    // Timeline interaction variables
    let isDragging = false;
    let wasPlaying = false;
    
    // Timeline drag functionality
    function handleTimelineClick(e) {
        if (!video.duration) return;
        
        const rect = timelineBar.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const percentage = Math.max(0, Math.min(1, clickX / rect.width));
        const newTime = percentage * video.duration;
        
        video.currentTime = newTime;
        updateTimelinePosition(percentage);
    }
    
    function handleTimelineDrag(e) {
        if (!isDragging || !video.duration) return;
        
        const rect = timelineBar.getBoundingClientRect();
        const dragX = e.clientX - rect.left;
        const percentage = Math.max(0, Math.min(1, dragX / rect.width));
        const newTime = percentage * video.duration;
        
        video.currentTime = newTime;
        updateTimelinePosition(percentage);
    }
    
    function updateTimelinePosition(percentage) {
        timelineProgress.style.width = (percentage * 100) + '%';
        
        // Update time display
        const currentMinutes = Math.floor(video.currentTime / 60);
        const currentSeconds = Math.floor(video.currentTime % 60);
        const totalMinutes = Math.floor(video.duration / 60);
        const totalSeconds = Math.floor(video.duration % 60);
        
        timeDisplay.textContent = 
            `${currentMinutes.toString().padStart(2, '0')}:${currentSeconds.toString().padStart(2, '0')} / ` +
            `${totalMinutes.toString().padStart(2, '0')}:${totalSeconds.toString().padStart(2, '0')}`;
    }
    
    // Timeline event listeners
    timelineBar.addEventListener('click', handleTimelineClick);
    
    timelineHandle.addEventListener('mousedown', (e) => {
        isDragging = true;
        wasPlaying = !video.paused;
        video.pause();
        timelineHandle.style.cursor = 'grabbing';
        
        document.addEventListener('mousemove', handleTimelineDrag);
        document.addEventListener('mouseup', () => {
            isDragging = false;
            timelineHandle.style.cursor = 'grab';
            if (wasPlaying) video.play();
            
            document.removeEventListener('mousemove', handleTimelineDrag);
        }, { once: true });
        
        e.preventDefault();
    });
    
    // Update timeline on video time change
    video.addEventListener('timeupdate', () => {
        if (!isDragging && video.duration) {
            const percentage = video.currentTime / video.duration;
            updateTimelinePosition(percentage);
        }
    });
    
    // Handle video metadata loaded
    video.addEventListener('loadedmetadata', () => {
        updateTimelinePosition(0);
    });
    
    // Create vertical controls container with black background
    const verticalControlsContainer = document.createElement('div');
    Object.assign(verticalControlsContainer.style, {
        position: 'fixed',
        top: '8px',
        right: '8px',
        zIndex: '999999999',
        background: 'rgba(128, 97, 59, 0.4)',
        borderRadius: '6px',
        padding: '2px',
        display: 'flex',
        flexDirection: 'column',
        gap: '1px',
        pointerEvents: 'auto'
    });
    document.body.appendChild(verticalControlsContainer);

    // Create control buttons - positioned relative to container
    const toggleBtn = createImageBtn('stickers/con mắt (show hide controls).png', 0, 0, 'toggleBtn');
    const toggleVideoTopBtn = createImageBtn('stickers/full screen simulator.png', 0, 0, 'videoTopBtn');
    const playPauseBtn = createImageBtn('stickers/pause.png', 0, 0, 'playPauseBtn');
    const rewind3Btn = createImageBtn('stickers/rewind 3s.png', 0, 0, 'rewind3s');
    const wind3Btn = createImageBtn('stickers/wind 3s.png', 0, 0, 'wind3s');
    const loopBtn = createImageBtn('stickers/loop 1.png', 0, 0, 'loopBtn');
    const recordBtn = createImageBtn('stickers/screen.png', 0, 0, 'recordBtn'); // Add record button
    const copyBtn = createImageBtn('stickers/copy.png', 0, 0, 'copyBtn');
    const copyRubyBtn = createImageBtn('stickers/idea.png', 0, 0, 'copyRubyBtn');
    const copyAllBtn = createImageBtn('stickers/list.png', 0, 0, 'copyAllBtn');
    const bookmarkBtn = createImageBtn('stickers/bookmark.png', 0, 0, 'bookmarkBtn');
    
    // Modify button styles to be relative positioned instead of fixed
    [toggleBtn, toggleVideoTopBtn, playPauseBtn, rewind3Btn, wind3Btn, loopBtn, recordBtn, copyBtn, copyRubyBtn, copyAllBtn, bookmarkBtn].forEach(btn => {
        btn.style.position = 'relative';
        btn.style.top = '0';
        btn.style.right = '0';
        btn.style.margin = '0';
    });
    
    // Add buttons to vertical container
    verticalControlsContainer.appendChild(toggleBtn);
    verticalControlsContainer.appendChild(toggleVideoTopBtn);
    verticalControlsContainer.appendChild(playPauseBtn);
    verticalControlsContainer.appendChild(rewind3Btn);
    verticalControlsContainer.appendChild(wind3Btn);
    verticalControlsContainer.appendChild(loopBtn);
    verticalControlsContainer.appendChild(recordBtn); // Add record button after loop
    verticalControlsContainer.appendChild(copyBtn);
    verticalControlsContainer.appendChild(copyRubyBtn);
    verticalControlsContainer.appendChild(copyAllBtn); // Add copy all button after copy ruby
    verticalControlsContainer.appendChild(bookmarkBtn); // Add bookmark button after copy all button

    // ---- Anki send button (📀) injected directly after bookmark ----
    const ankiBtn = document.createElement('button');
    ankiBtn.id = 'cheemsub-anki-btn';
    ankiBtn.textContent = '📀';
    ankiBtn.title = 'Gửi câu + video vào Anki';
    ankiBtn.style.cssText = 'position:relative;display:block;width:28px;height:28px;background:transparent;border:none;font-size:16px;cursor:pointer;filter:drop-shadow(0 0 2px #000);transition:transform .15s;padding:4px 6px;margin:0;line-height:20px;text-align:center;';
    ankiBtn.onmouseenter = () => ankiBtn.style.transform = 'scale(1.15)';
    ankiBtn.onmouseleave = () => ankiBtn.style.transform = 'scale(1)';
    // Single click: gửi note; Double click: mở bảng trạng thái AnkiConnect
    let ankiClickCount = 0;
    let ankiClickTimer = null;
    ankiBtn.onclick = () => {
        ankiClickCount++;
        if (ankiClickCount === 1) {
            ankiClickTimer = setTimeout(() => {
                // single
                sendCurrentSentenceAndVideoToAnki();
                ankiClickCount = 0;
            }, 250);
        } else if (ankiClickCount === 2) {
            clearTimeout(ankiClickTimer);
            ankiClickCount = 0;
            toggleAnkiStatusPanel();
        }
    };
    verticalControlsContainer.appendChild(ankiBtn);
    
    // Loop functionality
    let loopState = 0;
    let loopStart = 0;
    let loopEnd = 0;
    
    // Store loop data globally for audio feature
    window.currentLoopStart = undefined;
    window.currentLoopEnd = undefined;
    
    // Global function to reset loop state from outside showSubtitle
    window.resetLoopFromExternal = () => {
        loopState = 0;
        loopStart = 0;
        loopEnd = 0;
        window.currentLoopStart = undefined;
        window.currentLoopEnd = undefined;
        window.manualLoopActive = false;
        
        const loopBtn = document.getElementById('loopBtn');
        if (loopBtn) {
            const loopImg = loopBtn.querySelector('img');
            loopBtn.style.background = 'rgba(128,128,128,0.5)';
            if (loopImg) loopImg.src = getCachedImageURL('stickers/loop 1.png');
        }
    };
    

    
    // Optimized function to update only audio buttons without re-rendering entire table
    let updateAudioTimeout = null;
    const debouncedUpdateAudioButtons = () => {
        clearTimeout(updateAudioTimeout);
        updateAudioTimeout = setTimeout(async () => {
            if (typeof updateAllAudioButtons === 'function') {
                await updateAllAudioButtons();
            }
            
            // Update video buttons as well
            if (typeof updateAllVideoButtons === 'function') {
                await updateAllVideoButtons();
            }
        }, 50); // Faster update for audio buttons only
    };

    loopBtn.onclick = () => {
        // Immediate visual feedback for better UX
        loopBtn.style.opacity = '0.7';
        setTimeout(() => loopBtn.style.opacity = '1', 100);
        
        const loopImg = loopBtn.querySelector('img');
        
        if (loopState === 0) {
            loopStart = video.currentTime;
            loopBtn.style.background = 'yellow';
            if (loopImg) loopImg.src = getCachedImageURL('stickers/loop 2.png');
            loopState = 1;
            window.manualLoopActive = true;
        } else if (loopState === 1) {
            loopEnd = video.currentTime;
            if (loopEnd <= loopStart) {
                alert("Thời điểm kết thúc phải sau thời điểm bắt đầu!");
                loopBtn.style.background = 'rgba(128,128,128,0.5)';
                if (loopImg) loopImg.src = getCachedImageURL('stickers/loop 1.png');
                loopState = 0;
                window.currentLoopStart = undefined;
                window.currentLoopEnd = undefined;
                window.manualLoopActive = false;
            } else {
                loopBtn.style.background = 'limegreen';
                if (loopImg) loopImg.src = getCachedImageURL('stickers/loop 3.png');
                loopState = 2;
                window.currentLoopStart = loopStart;
                window.currentLoopEnd = loopEnd;
                window.manualLoopActive = true;
            }
        } else {
            loopState = 0;
            loopBtn.style.background = 'rgba(128,128,128,0.5)';
            if (loopImg) loopImg.src = getCachedImageURL('stickers/loop 1.png');
            window.currentLoopStart = undefined;
            window.currentLoopEnd = undefined;
            window.manualLoopActive = false;
            

        }
        
        // Update only audio buttons for better performance (no table re-render)
        debouncedUpdateAudioButtons();
        
        // Update record button state when loop state changes
        updateRecordButtonState();
    };
    
    // Record button functionality
    let recordingState = 0; // 0: inactive, 1: recording, 2: recorded
    let currentRecordingId = null;
    
    function updateRecordButtonState() {
        const recordImg = recordBtn.querySelector('img');
        
        if (!canRecordVideo()) {
            // Recording not supported
            recordBtn.style.background = 'rgba(128,128,128,0.3)';
            recordBtn.style.opacity = '0.5';
            recordBtn.title = 'Browser không hỗ trợ ghi video';
            if (recordImg) recordImg.src = getCachedImageURL('stickers/screen.png');
            return;
        }
        
        if (loopState === 2 && recordingState === 0) {
            // Loop completed, ready to record
            recordBtn.style.background = 'rgba(255, 0, 0, 0.8)'; // Red background
            recordBtn.style.opacity = '1';
            recordBtn.title = 'Ghi video đoạn loop (📹)';
            if (recordImg) recordImg.src = getCachedImageURL('stickers/screen.png');
        } else if (recordingState === 1) {
            // Currently recording
            recordBtn.style.background = 'rgba(255, 100, 100, 0.9)';
            recordBtn.style.opacity = '1';
            recordBtn.title = 'Đang ghi video... (⏹️)';
            if (recordImg) recordImg.src = getCachedImageURL('stickers/pause.png');
        } else if (recordingState === 2 && currentRecordingId) {
            // Recording completed
            recordBtn.style.background = 'rgba(0, 200, 0, 0.8)'; // Green background
            recordBtn.style.opacity = '1';
            recordBtn.title = 'Xem video đã ghi (▶️)';
            if (recordImg) recordImg.src = getCachedImageURL('stickers/play.png');
            
            // Update video buttons when recording is completed
            if (typeof updateAllVideoButtons === 'function') {
                setTimeout(() => {
                    updateAllVideoButtons();
                }, 100);
            }
        } else {
            // Default inactive state
            recordBtn.style.background = 'rgba(128,128,128,0.5)';
            recordBtn.style.opacity = '0.7';
            recordBtn.title = 'Cần hoàn thành loop trước khi ghi';
            if (recordImg) recordImg.src = getCachedImageURL('stickers/screen.png');
            
            // Update video buttons when recording state changes
            if (typeof updateAllVideoButtons === 'function') {
                setTimeout(() => {
                    updateAllVideoButtons();
                }, 100);
            }
        }
    }
    
    // Handle single click and double click for record button
    let clickTimeout = null;
    let clickCount = 0;
    
    const handleRecordClick = async () => {
        // Immediate visual feedback
        recordBtn.style.opacity = '0.7';
        setTimeout(() => recordBtn.style.opacity = '1', 100);
        
        if (!canRecordVideo()) {
            showNotification('Browser không hỗ trợ ghi video!', 'error');
            return;
        }
        
        if (recordingState === 0) {
            // Start recording
            if (loopState !== 2) {
                showNotification('Cần hoàn thành loop trước khi ghi video!', 'error');
                return;
            }
            
            if (!window.currentLoopStart || !window.currentLoopEnd) {
                showNotification('Không tìm thấy thông tin loop!', 'error');
                return;
            }
            
            recordingState = 1;
            updateRecordButtonState();
            
            const success = await startVideoRecording(
                window.currentLoopStart, 
                window.currentLoopEnd, 
                null, // noteId - will add this when integrating with vocabulary
                'medium' // quality preset
            );
            
            if (success) {
                showNotification('Bắt đầu ghi video...', 'success');
                
                // Wait for recording to complete
                const duration = (window.currentLoopEnd - window.currentLoopStart) * 1000;
                setTimeout(() => {
                    recordingState = 2;
                    // currentRecordingId will be set by recording completion
                    updateRecordButtonState();
                }, duration + 1000); // Add 1 second buffer
            } else {
                recordingState = 0;
                updateRecordButtonState();
            }
            
        } else if (recordingState === 1) {
            // Stop current recording
            stopVideoRecording();
            recordingState = 0;
            updateRecordButtonState();
            showNotification('Đã dừng ghi video', 'success');
            
        } else if (recordingState === 2 && currentRecordingId) {
            // Play recorded video
            await playRecordedVideo(currentRecordingId);
        }
    };
    
    const handleRecordDoubleClick = () => {
        // Double click to reset record state back to initial
        if (recordingState === 2) {
            recordingState = 0;
            currentRecordingId = null;
            window.currentRecordingId = null;
            updateRecordButtonState();
            showNotification('Đã reset trạng thái record', 'info');
            
            // Update all video buttons when reset
            if (typeof updateAllVideoButtons === 'function') {
                setTimeout(() => {
                    updateAllVideoButtons();
                }, 100);
            }
        }
    };
    
    recordBtn.addEventListener('click', (e) => {
        clickCount++;
        
        if (clickCount === 1) {
            // Single click - wait to see if double click follows
            clickTimeout = setTimeout(() => {
                handleRecordClick();
                clickCount = 0;
            }, 300); // 300ms delay to detect double click
        } else if (clickCount === 2) {
            // Double click detected
            clearTimeout(clickTimeout);
            handleRecordDoubleClick();
            clickCount = 0;
        }
    });
    
    // Initialize record button state
    updateRecordButtonState();
    
    // Function to update current recording ID from recording system
    window.setCurrentRecordingId = (recordingId) => {
        currentRecordingId = recordingId;
        window.currentRecordingId = recordingId;
        recordingState = 2;
        updateRecordButtonState();
        
        // Auto-download video when recording ID is set (green button state)
        autoDownloadRecordedVideo(recordingId);
        
        // Update all video buttons when recording is completed
        if (typeof updateAllVideoButtons === 'function') {
            setTimeout(() => {
                updateAllVideoButtons();
            }, 200);
        }
    };
    
    // Simple timeupdate listener like in the sample file
    video.addEventListener('timeupdate', () => {
        if (loopState === 2 && (video.currentTime > loopEnd || video.currentTime < loopStart)) {
            video.currentTime = loopStart;
        }
    });
    
    // Handle fullscreen mode changes
    const handleFullscreenChange = () => {
        const fullscreenElement = document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement;
        
        // No horizontal container needed - controlsBox handles horizontal buttons
        
        // Handle verticalControlsContainer (unified vertical buttons container)
        if (verticalControlsContainer && verticalControlsContainer.parentNode) {
            verticalControlsContainer.parentNode.removeChild(verticalControlsContainer);
            
            if (fullscreenElement) {
                fullscreenElement.appendChild(verticalControlsContainer);
            } else {
                document.body.appendChild(verticalControlsContainer);
            }
            
            // Ensure verticalControlsContainer positioning and visibility
            verticalControlsContainer.style.zIndex = '999999999';
            verticalControlsContainer.style.visibility = 'visible';
            verticalControlsContainer.style.position = 'fixed';
            verticalControlsContainer.style.pointerEvents = 'auto';
            verticalControlsContainer.style.display = 'flex';
            verticalControlsContainer.style.top = '8px';
            verticalControlsContainer.style.right = '8px';
            verticalControlsContainer.style.flexDirection = 'column';
            verticalControlsContainer.style.gap = '2px';
        }
        
        // Handle noteSheet (vocabulary table)
        const noteSheet = document.getElementById('noteSheet');
        if (noteSheet && noteSheet.parentNode && noteSheet.style.display !== 'none') {
            noteSheet.parentNode.removeChild(noteSheet);
            
            if (fullscreenElement) {
                fullscreenElement.appendChild(noteSheet);
            } else {
                document.body.appendChild(noteSheet);
            }
            
            // Ensure noteSheet positioning and visibility
            noteSheet.style.zIndex = '999999999';
            noteSheet.style.visibility = 'visible';
            noteSheet.style.position = 'fixed';
            noteSheet.style.pointerEvents = 'auto';
        }
        
        // Handle flashcardWindow
        const flashcardWindow = document.querySelector('.flashcard-window');
        if (flashcardWindow && flashcardWindow.parentNode) {
            flashcardWindow.parentNode.removeChild(flashcardWindow);
            
            if (fullscreenElement) {
                fullscreenElement.appendChild(flashcardWindow);
            } else {
                document.body.appendChild(flashcardWindow);
            }
            
            // Ensure flashcardWindow positioning and visibility
            flashcardWindow.style.zIndex = '999999999';
            flashcardWindow.style.visibility = 'visible';
            flashcardWindow.style.position = 'fixed';
            flashcardWindow.style.pointerEvents = 'auto';
        }
        
        // Handle controlsBox (legacy - may not be needed but keep for safety)
        if (controlsBox && controlsBox.parentNode) {
            controlsBox.parentNode.removeChild(controlsBox);
            
            if (fullscreenElement) {
                fullscreenElement.appendChild(controlsBox);
            } else {
                document.body.appendChild(controlsBox);
            }
            
            // Ensure controlsBox positioning and visibility
            controlsBox.style.zIndex = '999999999';
            controlsBox.style.visibility = 'visible';
            controlsBox.style.position = 'fixed';
            controlsBox.style.pointerEvents = 'auto';
            controlsBox.style.display = 'flex';
            controlsBox.style.top = '8px';
            controlsBox.style.right = '38px';
        }
        
        // Handle timeline container
        if (timelineContainer && timelineContainer.parentNode) {
            timelineContainer.parentNode.removeChild(timelineContainer);
            
            if (fullscreenElement) {
                fullscreenElement.appendChild(timelineContainer);
            } else {
                document.body.appendChild(timelineContainer);
            }
            
            // Ensure timeline positioning and visibility
            timelineContainer.style.zIndex = '2147483647';
            timelineContainer.style.visibility = 'visible';
            timelineContainer.style.position = 'fixed';
            timelineContainer.style.pointerEvents = 'auto';
        }
        
        // Handle settings panel
        if (settings && settings.parentNode) {
            settings.parentNode.removeChild(settings);
            
            if (fullscreenElement) {
                fullscreenElement.appendChild(settings);
            } else {
                document.body.appendChild(settings);
            }
            
            // Ensure settings positioning and visibility
            settings.style.zIndex = '999999999';
            settings.style.visibility = 'visible';
            settings.style.position = 'fixed';
            settings.style.pointerEvents = 'auto';
        }
    };
    
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    
    // Handle fullscreen exit to sync button state
    document.addEventListener('fullscreenchange', () => {
        const isInFullscreen = document.fullscreenElement || 
                              document.webkitFullscreenElement || 
                              document.mozFullScreenElement;
        
        if (!isInFullscreen && isVideoOnTop) {
            // User exited fullscreen (probably with ESC key)
            // Restore the extension state
            originalStyles.forEach((style, el) => {
                el.style.display = style.display ?? '';
            });
            originalStyles.clear();
            
            video.style.zIndex = '0';
            video.style.position = '';
            video.style.width = '';
            video.style.height = '';
            isVideoOnTop = false;
        }
    });
    
    // Toggle button functionality
    toggleBtn.onclick = () => {
        controlsBox.style.display = controlsBox.style.display === 'none' ? 'flex' : 'none';
    };
    
    // Copy current subtitle functionality
    copyBtn.onclick = () => {
        if (idx < subs.length && subs[idx] && subs[idx].text) {
            copyTextWithoutRuby(textDiv);
            copyBtn.style.background = 'limegreen';
            setTimeout(() => {
                copyBtn.style.background = 'transparent';
            }, 500);
        }
    };

    // Copy ruby only functionality
    copyRubyBtn.onclick = () => {
        if (idx < subs.length && subs[idx] && subs[idx].text) {
            copyOnlyRuby(textDiv);
            copyRubyBtn.style.background = 'limegreen';
            setTimeout(() => {
                copyRubyBtn.style.background = 'transparent';
            }, 500);
        }
    };

    // Copy all loop subtitles functionality
    copyAllBtn.title = 'Copy tất cả phụ đề trong khoảng loop (text only)';
    copyAllBtn.onclick = () => {
        copyAllLoopSubtitles(subs);
        copyAllBtn.style.background = 'limegreen';
        setTimeout(() => {
            copyAllBtn.style.background = 'transparent';
        }, 500);
    };
    
    // Bookmark functionality
    let bookmarkClickCount = 0;
    let bookmarkClickTimeout = null;
    bookmarkBtn.title = 'Bookmark current subtitle (click once to save, double-click to view list)';
    
    bookmarkBtn.onclick = () => {
        // Lưu trữ phụ đề và video vào biến toàn cục để phím tắt vẫn hoạt động sau khi nhấn button
        window.cheemsubSubsArray = subs;
        window.cheemsubVideoElement = video;
        
        bookmarkClickCount++;
        
        if (bookmarkClickCount === 1) {
            // Single click - wait to see if double click follows
            bookmarkClickTimeout = setTimeout(() => {
                // Handle single click - save current subtitle as bookmark
                if (window.currentActiveSubtitle) {
                    const currentTime = video.currentTime;
                    const currentOffset = preset.timeOffset || 0;
                    
                    // Lấy HTML từ textDiv để giữ định dạng ruby và màu sắc
                    const subtitleHTML = textDiv.innerHTML;
                    
                    // Save bookmark with current subtitle HTML content, timestamp, and fixed offset
                    saveCurrentSubtitleBookmark(subtitleHTML, currentTime, currentOffset);
                    
                    // Visual feedback
                    bookmarkBtn.style.background = '#4CAF50';
                    setTimeout(() => {
                        bookmarkBtn.style.background = 'transparent';
                    }, 500);
                } else {
                    showBookmarkNotification('Không có phụ đề đang phát để lưu bookmark');
                }
                
                bookmarkClickCount = 0;
            }, 300); // 300ms delay to detect double click
        } else if (bookmarkClickCount === 2) {
            // Double click detected
            clearTimeout(bookmarkClickTimeout);
            bookmarkClickCount = 0;
            
            // Show bookmarks list
            showBookmarksList(video, subs);
        }
    };
    
    // Setup subtitle wrapper
    Object.assign(wrapper.style, {
        position: 'fixed',
        left: '50%',
        bottom: bottomPx + 'px',
        transform: 'translateX(-50%)',
        zIndex: 2147483647,
        textAlign: 'center',
        pointerEvents: 'none'
    });
    
    // Setup subtitle box
    Object.assign(subtitleBox.style, {
        background: `rgba(0,0,0,${bgOpacity})`,
        color: fontColor,
        padding: '8px',
        borderRadius: '6px',
        fontSize: fontSize + 'px',
        minWidth: '90vw',
        width: 'fit-content',
        pointerEvents: 'auto',
        whiteSpace: 'pre-line',
        lineHeight: lineHeight,
        fontFamily,
        userSelect: 'text', // Allow text selection
        cursor: 'text' // Show text cursor
    });
    
    textDiv.style.fontWeight = isBold ? 'bold' : 'normal';
    textDiv.style.color = fontColor;
    textDiv.style.fontFamily = fontFamily;
    textDiv.style.userSelect = 'text'; // Allow text selection
    textDiv.style.cursor = 'text'; // Show text cursor
    textDiv.style.display = 'block'; // Ensure block display for better selection
    
    subtitleBox.appendChild(textDiv);
    wrapper.appendChild(subtitleBox);
    document.body.appendChild(wrapper);
    
    // Add CSS for better text selection (excluding ruby elements)
    const style = document.createElement('style');
    style.textContent = `
        .subtitle-container * {
            user-select: text !important;
        }
        .subtitle-container ruby rt {
            user-select: none !important;
            pointer-events: none !important;
        }
        .subtitle-container ruby rp {
            user-select: none !important;
            pointer-events: none !important;
        }
        .subtitle-container ruby rt::selection {
            background: transparent !important;
        }
        .subtitle-container ruby rp::selection {
            background: transparent !important;
        }
    `;
    document.head.appendChild(style);
    
    // Add context menu for copy functionality
    textDiv.addEventListener('contextmenu', (e) => {
        // Allow default context menu for copy functionality
        e.stopPropagation();
    });
    
    // Add double-click to select all subtitle text (excluding ruby/furigana)
    textDiv.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        selectTextWithoutRuby(textDiv);
    });
    
    // Add keyboard shortcut for copying text without ruby
    textDiv.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.key === 'c') {
            e.preventDefault();
            copyTextWithoutRuby(textDiv);
        }
    });
    
    // Add hover functionality to pause/resume video
    let wasPlayingBeforeHover = false;
    
    subtitleBox.addEventListener('mouseenter', () => {
        if (!video.paused) {
            wasPlayingBeforeHover = true;
            video.pause();
            // Update play/pause button image
            const playPauseImg = playPauseBtn.querySelector('img');
            if (playPauseImg) {
                playPauseImg.src = getCachedImageURL('stickers/play.png');
            }
            const playPauseInnerBtn = document.getElementById('playPause');
            if (playPauseInnerBtn) {
                const innerImg = playPauseInnerBtn.querySelector('img');
                if (innerImg) {
                    innerImg.src = getCachedImageURL('stickers/play.png');
                } else {
                    playPauseInnerBtn.textContent = '▶️';
                }
            }
        } else {
            wasPlayingBeforeHover = false;
        }
    });
    
    subtitleBox.addEventListener('mouseleave', () => {
        if (wasPlayingBeforeHover) {
            video.play();
            // Update play/pause button image
            const playPauseImg = playPauseBtn.querySelector('img');
            if (playPauseImg) {
                playPauseImg.src = getCachedImageURL('stickers/pause.png');
            }
            const playPauseInnerBtn = document.getElementById('playPause');
            if (playPauseInnerBtn) {
                const innerImg = playPauseInnerBtn.querySelector('img');
                if (innerImg) {
                    innerImg.src = getCachedImageURL('stickers/pause.png');
                } else {
                    playPauseInnerBtn.textContent = '⏸️';
                }
            }
            wasPlayingBeforeHover = false;
        }
    });
    
    // Apply outline function
    const applyOutline = () => {
        textDiv.style.textShadow = '';
        if (outlineType === 'shadow') {
            let o = [];
            for (let i = -outlineWidth; i <= outlineWidth; i++) {
                for (let j = -outlineWidth; j <= outlineWidth; j++) {
                    if (i || j) o.push(`${i}px ${j}px 0 black`);
                }
            }
            textDiv.style.textShadow = o.join(',');
        }
    };
    
    applyOutline();
    
    // Setup controls
    document.body.appendChild(controlsBox);
    Object.assign(controlsBox.style, {
        position: 'fixed',
        top: '8px',
        right: '38px',
        zIndex: 2147483646,
        pointerEvents: 'auto',
        display: 'flex',
        gap: '4px'
    });
    
    controlsBox.innerHTML = `
        <div style="display:flex;flex-direction:column;align-items:center;gap:4px">
            <!-- 10 nút ngang với nền đen chung -->
            <div style="display:flex;gap:2px;background:rgba(0,0,0,0.7);padding:4px;border-radius:8px;">
                <button id="dataManagementBtn" class="cheemsubs-fast-btn" title="Quản lý dữ liệu">
                    <img src="${getCachedImageURL('stickers/cache history.png')}" style="width: 20px; height: 20px; pointer-events: none; filter: hue-rotate(60deg);">
                </button>
                <button id="customShortcutBtn" class="cheemsubs-fast-btn">
                    <img src="${getCachedImageURL('stickers/shortcut button.png')}" style="width: 20px; height: 20px; pointer-events: none;">
                </button>
                <button id="cacheHistoryBtn" class="cheemsubs-fast-btn">
                    <img src="${getCachedImageURL('stickers/cache history.png')}" style="width: 20px; height: 20px; pointer-events: none;">
                </button>
                <button id="noteBtn" class="cheemsubs-fast-btn">
                    <img src="${getCachedImageURL('stickers/vocabulary sheet.png')}" style="width: 20px; height: 20px; pointer-events: none;">
                </button>
                <button id="prevBtn" class="cheemsubs-fast-btn">
                    <img src="${getCachedImageURL('stickers/previous sub.png')}" style="width: 20px; height: 20px; pointer-events: none;">
                </button>
                <button id="playPause" class="cheemsubs-fast-btn">
                    <img src="${getCachedImageURL('stickers/pause.png')}" style="width: 20px; height: 20px; pointer-events: none;">
                </button>
                <button id="nextBtn" class="cheemsubs-fast-btn">
                    <img src="${getCachedImageURL('stickers/next sub.png')}" style="width: 20px; height: 20px; pointer-events: none;">
                </button>
                <button id="toggleSettings" class="cheemsubs-fast-btn">
                    <img src="${getCachedImageURL('stickers/settings.png')}" style="width: 20px; height: 20px; pointer-events: none;">
                </button>
                <button id="upBtn" class="cheemsubs-fast-btn">
                    <img src="${getCachedImageURL('stickers/subtitle up.png')}" style="width: 20px; height: 20px; pointer-events: none;">
                </button>
                <button id="downBtn" class="cheemsubs-fast-btn">
                    <img src="${getCachedImageURL('stickers/subtitle down.png')}" style="width: 20px; height: 20px; pointer-events: none;">
                </button>
            </div>
        </div>
    `;
    
    // Add fast CSS styles for better performance
    const fastBtnStyle = document.createElement('style');
    fastBtnStyle.textContent = `
        .cheemsubs-fast-btn {
            background: transparent !important;
            color: white !important;
            border: none !important;
            padding: 4px 6px !important;
            border-radius: 6px !important;
            cursor: pointer !important;
            font-size: 16px !important;
            transition: opacity 0.1s ease, background-color 0.1s ease !important;
            user-select: none !important;
            -webkit-user-select: none !important;
            touch-action: manipulation !important;
        }
        .cheemsubs-fast-btn:hover {
            opacity: 0.8 !important;
        }
        .cheemsubs-fast-btn:active {
            opacity: 0.6 !important;
            transform: scale(0.95) !important;
        }
    `;
    document.head.appendChild(fastBtnStyle);
    
    // Setup settings panel
    document.body.appendChild(settings);
    Object.assign(settings.style, {
        position: 'fixed',
        top: '40px',
        right: '38px',
        zIndex: 2147483645,
        display: 'none',
        fontSize: '13px',
        color: '#ccc'
    });
    
    settings.innerHTML = `
        <div style="background:#222;padding:6px;border-radius:4px">
            Font: <select id="fontSelect">
                <option value="sans-serif">Sans</option>
                <option value="serif">Serif</option>
                <option value="monospace">Mono</option>
                <option value="Kosugi Maru">Kosugi Maru</option>
                <option value="Adobe Kaiti Std">Adobe Kaiti</option>
                <option value="Adobe Fangsong Std">Adobe Fangsong</option>
                <option value="Yuji Mai">Yuji Mai</option>
                <option value="Cherry Bomb One">Cherry Bomb One</option>
                <option value="RocknRoll One">RocknRoll One</option>
                <option value="Zen Kurenaido">Zen Kurenaido</option>
                <option value="Stick">Stick</option>
                <option value="Yuji Syuku">Yuji Syuku</option>
                <option value="Zen Maru Gothic">Zen Maru Gothic</option>
                <option value="Kiwi Maru">Kiwi Maru</option>
                <option value="New Tegomin">New Tegomin</option>
                <option value="Kaisei HarunoUmi">Kaisei HarunoUmi</option>
                <option value="DotGothic16">DotGothic16</option>
                <option value="Yusei Magic">Yusei Magic</option>
                <option value="Hachi Maru Pop">Hachi Maru Pop</option>
            </select><br>
            <label><input type="checkbox" id="boldToggle"> Bold</label><br>
            Outline: <label><input type="radio" name="outlineType" value="none">None</label>
            <label><input type="radio" name="outlineType" value="shadow">Shadow</label><br>
            Viền: <input id="outlineWidth" type="range" min="0" max="3" step="0.1" value="${outlineWidth}">
            <span id="owVal">${outlineWidth}</span>px<br>
            Line Height: <input id="lineHeight" type="range" min="0.5" max="2" step="0.1" value="${lineHeight}">
            <span id="lhVal">${lineHeight}</span><br>
            Size: <button id="incFont">➕</button> <button id="decFont">➖</button><br>
            Opacity: <button id="incOpacity">➕</button> <button id="decOpacity">➖</button><br>
            Text Color: <input type="color" id="colorPicker" value="${fontColor}"><br>
            Sync: <button id="syncMinus">−</button> <span id="offsetDisplay">${timeOffset.toFixed(1)}s</span> <button id="syncPlus">+</button><br>
            <button id="openSubListBtn" style="margin-top:6px;background:#444;color:#fff;border:none;border-radius:4px;padding:4px 8px;cursor:pointer">Danh sách phụ đề</button>
            <div id="subtitleListPanel" style="display:none;max-height:220px;overflow:auto;margin-top:6px;border:1px solid #333;border-radius:6px;background:#111;padding:4px"></div>
            <input id="offsetInput" type="number" step="0.1" style="width:50px;background:#444;border:none;color:white;padding:2px 4px;border-radius:4px" value="${timeOffset.toFixed(1)}"><br>
            <button id="resetPreset">Reset Preset</button>
        </div>
    `;
    
    // Event listeners for all controls
    document.getElementById('resetPreset').onclick = () => {
        clearPreset();
        alert("Đã xóa preset. Tải lại để áp dụng.");
    };
    
    // Removed - now handled by event delegation in setupFastEventHandlers
    
    function updateOffsetDisplay() {
        document.getElementById('offsetDisplay').textContent = `${timeOffset.toFixed(1)}s`;
        document.getElementById('offsetInput').value = timeOffset.toFixed(1);
    }
    
    document.getElementById('syncMinus').onclick = () => {
        timeOffset -= 0.1;
        updateOffsetDisplay();
        preset.timeOffset = timeOffset;
        savePreset(preset);
    };
    
    document.getElementById('syncPlus').onclick = () => {
        timeOffset += 0.1;
        updateOffsetDisplay();
        preset.timeOffset = timeOffset;
        savePreset(preset);
    };
    
    document.getElementById('offsetInput').onchange = e => {
        timeOffset = parseFloat(e.target.value) || 0;
        updateOffsetDisplay();
        preset.timeOffset = timeOffset;
        savePreset(preset);
    };

    // Subtitle list toggle and alignment to current time
    const subtitleListPanel = document.getElementById('subtitleListPanel');
    const openSubListBtn = document.getElementById('openSubListBtn');
    let subtitleListInitialized = false;

    function formatTimeShort(sec) {
        if (!isFinite(sec) || sec < 0) sec = 0;
        const m = Math.floor(sec / 60);
        const s = Math.floor(sec % 60);
        const ms = Math.floor((sec - Math.floor(sec)) * 1000);
        return `${m.toString().padStart(2,'0')}:${s.toString().padStart(2,'0')}.${ms.toString().padStart(3,'0')}`;
    }

    function populateSubtitleListOnce() {
        if (subtitleListInitialized) return;
        ensureNormalizedSubs();
        const frag = document.createDocumentFragment();
        subtitlePanelRows = new Array(normalizedSubs.length);
        for (let i = 0; i < normalizedSubs.length; i++) {
            const sub = normalizedSubs[i];
            const item = document.createElement('div');
            item.className = 'subtitle-list-item';
            item.dataset.index = String(i);
            item.style.cssText = 'padding:6px 8px;margin:2px 0;border-radius:6px;background:#1a1a1a;color:#ddd;cursor:pointer;line-height:1.3;transition:background .12s,outline .12s;';
            item.onmouseenter = () => item.style.background = '#2a2a2a';
            item.onmouseleave = () => { if (!item.classList.contains('cheemsubs-sub-active')) item.style.background = '#1a1a1a'; };
            const timeStr = `${formatTimeShort(sub.start)} ➜ ${formatTimeShort(sub.end)}`;
            const safeText = (sub.text || '').replace(/\n/g, ' ');
            item.innerHTML = `<div style="font-size:11px;color:#aaa">#${i+1} • ${timeStr}</div><div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${safeText}</div>`;
            frag.appendChild(item);
            subtitlePanelRows[i] = item;
        }
        subtitleListPanel.appendChild(frag);
        subtitleListInitialized = true;
        subtitlePanelBuilt = true;
    }

    function updatePanelActiveRow(currentTime) {
        if (!subtitlePanelBuilt || subtitleListPanel.style.display === 'none') return;
        const adjustedNow = (currentTime || 0) + (timeOffset || 0);
        const idx = findActiveIndex(adjustedNow);
        if (idx === lastPanelActiveIndex) return;

        if (lastPanelActiveIndex >= 0 && subtitlePanelRows[lastPanelActiveIndex]) {
            const el = subtitlePanelRows[lastPanelActiveIndex];
            el.classList.remove('cheemsubs-sub-active');
            el.style.background = '#1a1a1a';
        }
        if (idx >= 0 && subtitlePanelRows[idx]) {
            const el = subtitlePanelRows[idx];
            el.classList.add('cheemsubs-sub-active');
            el.style.background = 'rgba(30,192,255,0.12)';
            // auto scroll inside panel
            const top = subtitleListPanel.scrollTop;
            const bottom = top + subtitleListPanel.clientHeight;
            const rTop = el.offsetTop;
            const rBottom = rTop + el.offsetHeight;
            if (rTop < top || rBottom > bottom) {
                el.scrollIntoView({ block: 'nearest' });
            }
        }
        lastPanelActiveIndex = idx;
    }

    let panelSelectedIndex = -1; // clicked selection in panel

    if (openSubListBtn && subtitleListPanel) {
        openSubListBtn.onclick = () => {
            if (!subtitleListInitialized) populateSubtitleListOnce();
            const visible = subtitleListPanel.style.display !== 'none';
            subtitleListPanel.style.display = visible ? 'none' : 'block';
            if (!visible) {
                // just opened -> sync highlight and scroll
                updatePanelActiveRow(video.currentTime);
            }
        };

        // Align clicked subtitle so its start matches current video time
        subtitleListPanel.addEventListener('click', (e) => {
            const target = e.target.closest ? e.target.closest('.subtitle-list-item') : null;
            if (!target) return;
            const selIndex = parseInt(target.dataset.index || '-1', 10);
            if (isNaN(selIndex) || selIndex < 0 || selIndex >= subs.length) return;

            // Toggle single selection highlight (green) in panel list
            if (panelSelectedIndex >= 0 && subtitlePanelRows[panelSelectedIndex]) {
                subtitlePanelRows[panelSelectedIndex].classList.remove('cheemsubs-sub-selected');
            }
            panelSelectedIndex = selIndex;
            target.classList.add('cheemsubs-sub-selected');

            // Compute new offset so that at current video time, t == subs[selIndex].start
            timeOffset = subs[selIndex].start - video.currentTime;
            preset.timeOffset = timeOffset;
            savePreset(preset);
            updateOffsetDisplay();

            // Update current subtitle index immediately for snappy feedback
            idx = selIndex;
        });
    }
    
    // Optimized event handlers with immediate binding for better performance
    const setupFastEventHandlers = () => {
        // Use event delegation for better performance
        controlsBox.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            
            const target = e.target;
            const buttonId = target.id;
            
            console.log('Button clicked:', buttonId); // Debug log
            
            // Add immediate visual feedback
            if (target.classList.contains('cheemsubs-fast-btn')) {
                target.style.opacity = '0.6';
                requestAnimationFrame(() => {
                    target.style.opacity = '1';
                });
            }
            
            // Handle button actions
            switch(buttonId) {
                case 'dataManagementBtn':
                    handleDataManagementClick();
                    break;
                case 'customShortcutBtn':
                    handleCustomShortcutClick();
                    break;
                case 'cacheHistoryBtn':
                    handleCacheHistoryClick(target);
                    break;
                case 'noteBtn':
                    handleNoteButtonClick();
                    break;
                case 'prevBtn':
                    handlePrevButtonClick();
                    break;
                case 'nextBtn':
                    handleNextButtonClick();
                    break;
                case 'playPause':
                    handlePlayPauseClick(target);
                    break;
                case 'toggleSettings':
                    handleToggleSettings();
                    break;
                case 'copyRubyBtn':
                    console.log('Copy Ruby button clicked');
                    break;
                case 'copyAllBtn':
                    console.log('Copy All button clicked');
                    break;
                case 'recordBtn':
                    console.log('Record button clicked');
                    break;
                case 'upBtn':
                case 'downBtn':
                    // These are handled by existing mousedown events
                    break;
            }
        }, { capture: true });
    };
    
    // Separate handler functions for better performance
    const handleDataManagementClick = () => {
        console.log('Data Management button clicked'); // Debug log
        showDataManagementModal();
    };
    
    const handleCustomShortcutClick = () => {
        const shortcutPanel = document.getElementById('customShortcutPanel');
        if (shortcutPanel) {
            closeCustomShortcutPanel();
        } else {
            openCustomShortcutPanel();
        }
    };
    
    const handleCacheHistoryClick = async (target) => {
        try {
            const cachePanel = document.getElementById('cacheHistoryPanel');
            if (cachePanel) {
                closeCacheHistoryPanel();
            } else {
                await openCacheHistoryPanel();
            }
        } catch (error) {
            console.error('Error in cache history button:', error);
            alert('Lỗi khi mở cache history: ' + error.message);
        }
    };
    
    const handleNoteButtonClick = async () => {
        const noteSheet = document.getElementById('noteSheet');
        if (noteSheet && noteSheet.style.display === 'block') {
            closeNoteSheet();
        } else {
            await openNoteSheet();
        }
    };
    
    const handlePrevButtonClick = () => {
        const currentTime = video.currentTime + timeOffset;
        const currentSubtitle = subs[idx];
        
        // Check if we're near the beginning of current subtitle (within 1 second)
        const timeFromStart = currentTime - currentSubtitle.start;
        const threshold = 1.0; // 1 second threshold
        
        if (timeFromStart <= threshold && idx > 0) {
            // We're at the beginning of current subtitle, go to previous subtitle
            idx = idx - 1;
            video.currentTime = subs[idx].start - timeOffset;
        } else {
            // We're in the middle/end of current subtitle, go to beginning of current subtitle
            video.currentTime = currentSubtitle.start - timeOffset;
        }
    };
    
    const handleNextButtonClick = () => {
        idx = Math.min(subs.length - 1, idx + 1);
        video.currentTime = subs[idx].start + timeOffset;
    };
    
    const handlePlayPauseClick = (target) => {
        optimizedPlayPause(target);
    };
    
    const handleToggleSettings = () => {
        console.log('Settings toggle clicked'); // Debug log
        settings.style.display = settings.style.display === 'none' ? 'block' : 'none';
    };
    
    // Setup fast event handlers immediately
    setupFastEventHandlers();
    
    // prevBtn and nextBtn handlers moved to setTimeout above
    
    rewind3Btn.onclick = () => {
        video.currentTime = Math.max(0, video.currentTime - 3);
    };
    
    // Wind forward 3 seconds
    wind3Btn.onclick = () => {
        if (!video || isNaN(video.duration)) return;
        video.currentTime = Math.min(video.duration, (video.currentTime || 0) + 3);
    };
    

    
    let playing = true;
    
    // Optimized play/pause handling with immediate feedback
    const optimizedPlayPause = (triggerElement) => {
        // Immediate visual feedback
        triggerElement.style.opacity = '0.6';
        requestAnimationFrame(() => {
            triggerElement.style.opacity = '1';
        });
        
        playing = !playing;
        wasPlayingBeforeHover = false;
        
        // Update image button
        const playPauseImg = playPauseBtn.querySelector('img');
        if (playPauseImg) {
            playPauseImg.src = getCachedImageURL(playing ? 'stickers/pause.png' : 'stickers/play.png');
        }
        
        // Update inner play/pause button image if exists
        const playPauseInnerBtn = document.getElementById('playPause');
        if (playPauseInnerBtn) {
            const innerImg = playPauseInnerBtn.querySelector('img');
            if (innerImg) {
                innerImg.src = getCachedImageURL(playing ? 'stickers/pause.png' : 'stickers/play.png');
            } else {
                // Fallback to text if no image
                playPauseInnerBtn.textContent = playing ? '⏸️' : '▶️';
            }
        }
        
        // Handle video play/pause
        if (playing) {
            video.play().catch(e => console.log('Play failed:', e));
        } else {
            video.pause();
        }
    };
    
    // Use optimized handler for both buttons
    playPauseBtn.addEventListener('click', (e) => {
        e.preventDefault();
        optimizedPlayPause(e.target);
    }, { passive: false });
    
    // Inner button is handled by the event delegation system above
    
    // Font settings
    document.getElementById('fontSelect').value = fontFamily;
    document.getElementById('fontSelect').onchange = e => {
        fontFamily = e.target.value;
        textDiv.style.fontFamily = fontFamily;
        loadFontIfNeeded(fontFamily);
        savePreset(preset = { ...preset, fontFamily });
    };
    
    document.getElementById('boldToggle').checked = isBold;
    document.getElementById('boldToggle').onchange = e => {
        isBold = e.target.checked;
        textDiv.style.fontWeight = isBold ? 'bold' : 'normal';
        savePreset(preset = { ...preset, isBold });
    };
    
    document.getElementsByName('outlineType').forEach(r => {
        r.checked = r.value === outlineType;
        r.onchange = e => {
            outlineType = e.target.value;
            applyOutline();
            savePreset(preset = { ...preset, outlineType });
        };
    });
    
    document.getElementById('outlineWidth').oninput = e => {
        outlineWidth = parseFloat(e.target.value);
        document.getElementById('owVal').textContent = outlineWidth;
        applyOutline();
        savePreset(preset = { ...preset, outlineWidth });
    };
    
    document.getElementById('lineHeight').oninput = e => {
        lineHeight = parseFloat(e.target.value);
        textDiv.style.lineHeight = lineHeight;
        document.getElementById('lhVal').textContent = lineHeight;
        savePreset(preset = { ...preset, lineHeight });
    };
    
    document.getElementById('colorPicker').oninput = e => {
        fontColor = e.target.value;
        textDiv.style.color = fontColor;
        savePreset(preset = { ...preset, fontColor });
    };
    
    document.getElementById('incFont').onclick = () => {
        fontSize += 2;
        subtitleBox.style.fontSize = fontSize + 'px';
        savePreset(preset = { ...preset, fontSize });
    };
    
    document.getElementById('decFont').onclick = () => {
        fontSize = Math.max(10, fontSize - 2);
        subtitleBox.style.fontSize = fontSize + 'px';
        savePreset(preset = { ...preset, fontSize });
    };
    
    document.getElementById('incOpacity').onclick = () => {
        bgOpacity = Math.min(1, bgOpacity + 0.05);
        subtitleBox.style.background = `rgba(0,0,0,${bgOpacity})`;
        savePreset(preset = { ...preset, bgOpacity });
    };
    
    document.getElementById('decOpacity').onclick = () => {
        bgOpacity = Math.max(0, bgOpacity - 0.05);
        subtitleBox.style.background = `rgba(0,0,0,${bgOpacity})`;
        savePreset(preset = { ...preset, bgOpacity });
    };
    
    // Position controls
    let moveInterval;
    function moveSubtitle(dy) {
        bottomPx = Math.max(0, bottomPx + dy);
        wrapper.style.bottom = bottomPx + 'px';
        preset.bottomPx = bottomPx;
        savePreset(preset);
    }
    
    // Optimized up/down button handlers with immediate feedback
    const setupUpDownHandlers = () => {
        const upBtn = document.getElementById('upBtn');
        const downBtn = document.getElementById('downBtn');
        
        if (upBtn && downBtn) {
            // Add click handlers for keyboard shortcuts
            upBtn.addEventListener('click', (e) => {
                e.preventDefault();
                moveSubtitle(10);
            });
            
            downBtn.addEventListener('click', (e) => {
                e.preventDefault();
                moveSubtitle(-10);
            });
            
            // Use optimized event handlers with immediate visual feedback
            upBtn.addEventListener('mousedown', (e) => {
                e.target.style.opacity = '0.6';
                moveSubtitle(10);
                moveInterval = setInterval(() => moveSubtitle(10), 100);
            }, { passive: true });
            
            downBtn.addEventListener('mousedown', (e) => {
                e.target.style.opacity = '0.6';
                moveSubtitle(-10);
                moveInterval = setInterval(() => moveSubtitle(-10), 100);
            }, { passive: true });
            
            // Shared end handler for better performance
            const endHandler = (e) => {
                clearInterval(moveInterval);
                e.target.style.opacity = '1';
            };
            
            [upBtn, downBtn].forEach(btn => {
                btn.addEventListener('mouseup', endHandler, { passive: true });
                btn.addEventListener('mouseleave', endHandler, { passive: true });
                btn.addEventListener('touchend', endHandler, { passive: true });
            });
        }
    };
    
    // Setup up/down handlers immediately after controlsBox is created
    requestAnimationFrame(setupUpDownHandlers);
    
    // Video top toggle
    const originalStyles = new Map();
    let isVideoOnTop = false;
    
    toggleVideoTopBtn.onclick = async () => {
        if (!video) return alert('Không tìm thấy video');
        
        if (!isVideoOnTop) {
            // Enter fullscreen mode
            try {
                if (document.documentElement.requestFullscreen) {
                    await document.documentElement.requestFullscreen();
                } else if (document.documentElement.webkitRequestFullscreen) {
                    await document.documentElement.webkitRequestFullscreen();
                } else if (document.documentElement.mozRequestFullScreen) {
                    await document.documentElement.mozRequestFullScreen();
                } else if (document.documentElement.msRequestFullscreen) {
                    await document.documentElement.msRequestFullscreen();
                }
            } catch (err) {
                console.log('Could not enter fullscreen mode:', err);
            }
            
            // Hide other elements
            document.querySelectorAll('body *').forEach(el => {
                if (el !== video && !el.contains(video) && !wrapper.contains(el) && 
                    el !== controlsBox && !controlsBox.contains(el) && !settings.contains(el) && 
                    el !== toggleBtn && el !== toggleVideoTopBtn && el !== playPauseBtn && 
                    el !== rewind3Btn && el !== wind3Btn && el !== loopBtn && el !== recordBtn && el !== copyBtn && el !== copyRubyBtn && el !== copyAllBtn && el !== bookmarkBtn && el.id !== 'cheemsub-anki-btn' &&
                    el !== timelineContainer && !timelineContainer?.contains(el) &&
                    el.id !== 'noteSheet' && !el.closest('#noteSheet')) {
                    originalStyles.set(el, { display: el.style.display });
                    el.style.display = 'none';
                }
            });
            
            video.style.zIndex = '999999';
            video.style.position = 'fixed';
            video.style.top = '0';
            video.style.left = '0';
            video.style.width = '100vw';
            video.style.height = '100vh';
            
            // Ensure timeline is visible in fullscreen mode
            if (timelineContainer) {
                timelineContainer.style.zIndex = '9999999';
                timelineContainer.style.visibility = 'visible';
                timelineContainer.style.display = 'flex';
            }
            
            // Ensure controlsBox is visible in fullscreen mode
            if (controlsBox) {
                controlsBox.style.zIndex = '999999999';
                controlsBox.style.visibility = 'visible';
                controlsBox.style.display = 'flex';
                controlsBox.style.position = 'fixed';
                controlsBox.style.pointerEvents = 'auto';
                controlsBox.style.top = '8px';
                controlsBox.style.right = '38px';
            }
            
            // Force reload images for vertical buttons in fullscreen simulation
            const verticalButtons = [toggleBtn, playPauseBtn, toggleVideoTopBtn, rewind3Btn, wind3Btn, loopBtn, recordBtn, copyBtn, copyRubyBtn, copyAllBtn, bookmarkBtn, document.getElementById('cheemsub-anki-btn')];
            verticalButtons.forEach((btn, index) => {
                if (btn) {
                    btn.style.zIndex = '999999999';
                    btn.style.visibility = 'visible';
                    btn.style.opacity = '1';
                    const img = btn.querySelector('img');
                    if (img) {
                        const originalSrc = img.src;
                        img.style.display = 'block';
                        img.style.width = '20px';
                        img.style.height = '20px';
                        img.style.pointerEvents = 'none';
                        // Force reload
                        img.src = '';
                        setTimeout(() => {
                            img.src = originalSrc;
                            console.log(`Fullscreen simulation: Reloaded vertical button ${index} image`);
                        }, 20 + index * 5);
                    }
                }
            });
            
            isVideoOnTop = true;
        } else {
            // Exit fullscreen mode
            try {
                if (document.exitFullscreen) {
                    await document.exitFullscreen();
                } else if (document.webkitExitFullscreen) {
                    await document.webkitExitFullscreen();
                } else if (document.mozCancelFullScreen) {
                    await document.mozCancelFullScreen();
                } else if (document.msExitFullscreen) {
                    await document.msExitFullscreen();
                }
            } catch (err) {
                console.log('Could not exit fullscreen mode:', err);
            }
            
            // Restore other elements
            originalStyles.forEach((style, el) => {
                el.style.display = style.display ?? '';
            });
            originalStyles.clear();
            
            video.style.zIndex = '0';
            video.style.position = '';
            video.style.width = '';
            video.style.height = '';
            isVideoOnTop = false;
        }
    };
    
    // Update subtitle display
    function update() {
        let t = video.currentTime + timeOffset;
        while (idx < subs.length - 1 && t > subs[idx].end) idx++;
        while (idx > 0 && t < subs[idx].start) idx--;
        
        const currentText = (t >= subs[idx].start && t <= subs[idx].end) ? 
            subs[idx].text.replace(/\n/g, '<br>') : '';
        
        // Only update if text changed to preserve text selection
        if (textDiv.innerHTML !== currentText) {
            textDiv.innerHTML = currentText;
            
            // Store current active subtitle in window object for bookmark feature
            if (currentText) {
                window.currentActiveSubtitle = {
                    text: subs[idx].text,
                    index: idx,
                    timestamp: t,
                    start: subs[idx].start,
                    end: subs[idx].end
                };
            } else {
                window.currentActiveSubtitle = null;
            }
            
                    // Add data attributes for furigana extensions
            if (currentText) {
                textDiv.setAttribute('data-subtitle-text', subs[idx].text);
                textDiv.setAttribute('data-subtitle-index', idx);
                textDiv.setAttribute('data-subtitle-timestamp', t.toFixed(2));
                textDiv.classList.add('subtitle-text', 'furigana-enabled');
                
                // Dispatch event for furigana extensions
                const event = new CustomEvent('subtitleUpdated', {
                    detail: {
                        text: subs[idx].text,
                        index: idx,
                        timestamp: t,
                        element: textDiv
                    }
                });
                document.dispatchEvent(event);
            } else {
                textDiv.removeAttribute('data-subtitle-text');
                textDiv.removeAttribute('data-subtitle-index');
                textDiv.removeAttribute('data-subtitle-timestamp');
                textDiv.classList.remove('subtitle-text', 'furigana-enabled');
            }
        }
        
        requestAnimationFrame(update);
    }
    
    update();
}

// Custom shortcut management functions
function loadCustomShortcuts() {
    const saved = localStorage.getItem('cheemsubs_shortcuts');
    const defaults = {
        toggleSubtitle: 'v',
        playPause: 'Space',
        prevSubtitle: 'ArrowLeft',
        nextSubtitle: 'ArrowRight',
        rewind3s: 'ArrowDown',
        wind3s: 'PageDown',
        loop: 'l',
        copy: 'c',
        copyRuby: 'r',
        copyAll: 'a',
        record: 'g',
        bookmark: 'b',
        videoTop: 'f',
        openNotes: 'n',
        openCache: 'h',
        moveUp: 'ArrowUp',
        moveDown: 'PageUp',
        toggleSettings: 's'
    };

    // Merge saved with defaults so newly added actions (like wind3s) appear for existing users
    const result = saved ? { ...defaults, ...JSON.parse(saved) } : defaults;
    console.log('Loaded shortcuts:', result);
    return result;
}

function saveCustomShortcuts(shortcuts) {
    localStorage.setItem('cheemsubs_shortcuts', JSON.stringify(shortcuts));
}

function resetCustomShortcuts() {
    localStorage.removeItem('cheemsubs_shortcuts');
}

// Custom shortcut panel functions
function openCustomShortcutPanel() {
    const shortcuts = loadCustomShortcuts();
    
    const panel = document.createElement('div');
    panel.id = 'customShortcutPanel';
    panel.innerHTML = `
        <div style="
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: rgba(0, 0, 0, 0.95);
            border: 2px solid #9c27b0;
            border-radius: 12px;
            padding: 20px;
            z-index: 999999999;
            width: 500px;
            max-height: 70vh;
            overflow-y: auto;
            color: white;
            font-family: Arial, sans-serif;
            box-shadow: 0 4px 20px rgba(0,0,0,0.8);
        ">
            <div style="
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 20px;
                padding-bottom: 10px;
                border-bottom: 1px solid #444;
            ">
                <h2 style="margin: 0; color: #9c27b0; font-size: 20px;">⌨️ Custom Shortcuts</h2>
                <button id="closeShortcutPanel" style="
                    background: transparent;
                    color: white;
                    border: none;
                    padding: 6px;
                    border-radius: 4px;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    width: 32px;
                    height: 32px;
                    transition: background 0.2s ease;
                " onmouseover="this.style.background='rgba(255,255,255,0.1)'" onmouseout="this.style.background='transparent'"><img src="${getCachedImageURL('stickers/close.png')}" style="width: 16px; height: 16px;" alt="close" class="close-icon"></button>
            </div>
            
            <div style="margin-bottom: 20px;">
                <p style="margin: 0 0 15px 0; font-size: 14px; color: #ccc;">
                    Nhấn vào ô input và bấm phím muốn gán. Các phím đặc biệt sẽ hiển thị tên (Space, ArrowLeft, etc.)
                </p>
            </div>
            
            <div id="shortcutList" style="margin-bottom: 20px;">
                <!-- Shortcut items will be populated here -->
            </div>
            
            <div style="
                display: flex;
                gap: 10px;
                justify-content: center;
                padding-top: 15px;
                border-top: 1px solid #444;
            ">
                <button id="saveShortcuts" style="
                    background: #4caf50;
                    color: white;
                    border: none;
                    padding: 10px 20px;
                    border-radius: 4px;
                    cursor: pointer;
                    font-size: 14px;
                ">💾 Lưu cài đặt</button>
                <button id="resetShortcuts" style="
                    background: #ff9800;
                    color: white;
                    border: none;
                    padding: 10px 20px;
                    border-radius: 4px;
                    cursor: pointer;
                    font-size: 14px;
                ">🔄 Reset</button>
            </div>
        </div>
    `;
    
    document.body.appendChild(panel);
    
    // Fix button images in the panel
    fixButtonImages(panel);
    
    // Populate shortcut list
    const shortcutList = document.getElementById('shortcutList');
    const shortcutDescriptions = {
        toggleSubtitle: '<img src="' + getCachedImageURL('stickers/con mắt (show hide controls).png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Ẩn/Hiện phụ đề',
        playPause: '<img src="' + getCachedImageURL('stickers/pause.png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Phát/Tạm dừng',
        prevSubtitle: '<img src="' + getCachedImageURL('stickers/previous sub.png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Phụ đề trước',
        nextSubtitle: '<img src="' + getCachedImageURL('stickers/next sub.png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Phụ đề tiếp theo',
        rewind3s: '<img src="' + getCachedImageURL('stickers/rewind 3s.png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Lùi 3 giây',
        wind3s: '<img src="' + getCachedImageURL('stickers/wind 3s.png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Tiến 3 giây',
        loop: '<img src="' + getCachedImageURL('stickers/loop 1.png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Lặp đoạn',
        copy: '<img src="' + getCachedImageURL('stickers/copy.png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Sao chép phụ đề',
        copyRuby: '<img src="' + getCachedImageURL('stickers/idea.png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Sao chép ruby',
        copyAll: '<img src="' + getCachedImageURL('stickers/list.png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Sao chép tất cả',
        record: '<img src="' + getCachedImageURL('stickers/screen.png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Quay video',
        bookmark: '<img src="' + getCachedImageURL('stickers/bookmark.png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Lưu/Xem bookmark',
        videoTop: '<img src="' + getCachedImageURL('stickers/full screen simulator.png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Video lên trên',
        openNotes: '<img src="' + getCachedImageURL('stickers/vocabulary sheet.png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Mở ghi chú',
        openCache: '<img src="' + getCachedImageURL('stickers/cache history.png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Mở cache',
        moveUp: '<img src="' + getCachedImageURL('stickers/subtitle up.png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Di chuyển lên',
        moveDown: '<img src="' + getCachedImageURL('stickers/subtitle down.png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Di chuyển xuống',
        toggleSettings: '<img src="' + getCachedImageURL('stickers/settings.png') + '" style="width: 16px; height: 16px; margin-right: 8px; vertical-align: middle;"> Mở cài đặt'
    };
    
    let shortcutHTML = '';
    Object.keys(shortcutDescriptions).forEach(key => {
        shortcutHTML += `
            <div style="
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 8px 12px;
                margin-bottom: 8px;
                background: rgba(255,255,255,0.1);
                border-radius: 6px;
                border: 1px solid rgba(255,255,255,0.2);
            ">
                <span style="font-size: 14px; color: #fff; min-width: 200px; display: flex; align-items: center;">
                    ${shortcutDescriptions[key]}
                </span>
                <input type="text" 
                       id="shortcut_${key}" 
                       class="shortcut-input" 
                       value="${shortcuts[key] || ''}" 
                       placeholder="Nhấn phím..." 
                       readonly
                       style="
                           background: rgba(0,0,0,0.7);
                           color: white;
                           border: 1px solid #666;
                           padding: 6px 10px;
                           border-radius: 4px;
                           font-size: 12px;
                           width: 120px;
                           text-align: center;
                           cursor: pointer;
                       ">
            </div>
        `;
    });
    
    shortcutList.innerHTML = shortcutHTML;
    
    // Add event listeners for shortcut inputs
    document.querySelectorAll('.shortcut-input').forEach(input => {
        input.addEventListener('focus', () => {
            input.style.background = 'rgba(156, 39, 176, 0.3)';
            input.style.borderColor = '#9c27b0';
            input.value = 'Nhấn phím...';
        });
        
        input.addEventListener('blur', () => {
            input.style.background = 'rgba(0,0,0,0.7)';
            input.style.borderColor = '#666';
            if (input.value === 'Nhấn phím...') {
                const shortcutKey = input.id.replace('shortcut_', '');
                input.value = shortcuts[shortcutKey] || '';
            }
        });
        
        input.addEventListener('keydown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            
            let keyName = e.key;
            
            // Handle special keys
            if (e.key === ' ') keyName = 'Space';
            if (e.key === 'Control') keyName = 'Ctrl';
            if (e.key === 'Alt') keyName = 'Alt';
            if (e.key === 'Shift') keyName = 'Shift';
            if (e.key === 'Meta') keyName = 'Meta';
            if (e.key === 'Escape') keyName = 'Escape';
            
            // Check for duplicates
            const currentInputId = input.id;
            let isDuplicate = false;
            
            document.querySelectorAll('.shortcut-input').forEach(otherInput => {
                if (otherInput.id !== currentInputId && otherInput.value === keyName) {
                    isDuplicate = true;
                }
            });
            
            if (isDuplicate) {
                input.style.borderColor = '#f44336';
                input.value = 'Phím đã dùng!';
                setTimeout(() => {
                    input.style.borderColor = '#666';
                    const shortcutKey = input.id.replace('shortcut_', '');
                    input.value = shortcuts[shortcutKey] || '';
                }, 1500);
            } else {
                input.value = keyName;
                input.style.borderColor = '#4caf50';
            }
        });
    });
    
    // Add event listeners for buttons
    document.getElementById('closeShortcutPanel').addEventListener('click', () => {
        closeCustomShortcutPanel();
    });
    
    // Fix close button image
    const closeButton = document.getElementById('closeShortcutPanel');
    if (closeButton) {
        const closeImg = closeButton.querySelector('img');
        if (closeImg) {
            closeImg.src = getCachedImageURL('stickers/close.png');
        }
    }
    
    document.getElementById('saveShortcuts').addEventListener('click', () => {
        const newShortcuts = {};
        let hasError = false;
        
        document.querySelectorAll('.shortcut-input').forEach(input => {
            const shortcutKey = input.id.replace('shortcut_', '');
            const value = input.value.trim();
            
            if (value && value !== 'Nhấn phím...' && value !== 'Phím đã dùng!') {
                newShortcuts[shortcutKey] = value;
            } else if (value === 'Phím đã dùng!') {
                hasError = true;
            }
        });
        
        if (hasError) {
            alert('Vui lòng sửa các phím trùng lặp trước khi lưu!');
            return;
        }
        
        saveCustomShortcuts(newShortcuts);
        showNotification('Đã lưu cài đặt shortcut!', 'success');
        closeCustomShortcutPanel();
    });
    
    document.getElementById('resetShortcuts').addEventListener('click', () => {
        if (confirm('Bạn có chắc muốn reset tất cả shortcut về mặc định?')) {
            resetCustomShortcuts();
            showNotification('Đã reset tất cả shortcut!', 'success');
            closeCustomShortcutPanel();
        }
    });
}

function closeCustomShortcutPanel() {
    const panel = document.getElementById('customShortcutPanel');
    if (panel) {
        document.body.removeChild(panel);
    }
}

// Show notification function
function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.textContent = message;
    
    let bgColor = 'rgba(0, 0, 0, 0.8)';
    if (type === 'success') bgColor = 'rgba(76, 175, 80, 0.9)';
    else if (type === 'error') bgColor = 'rgba(244, 67, 54, 0.9)';
    else if (type === 'warning') bgColor = 'rgba(255, 152, 0, 0.9)';
    
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: ${bgColor};
        color: white;
        padding: 12px 20px;
        border-radius: 6px;
        font-size: 14px;
        z-index: 999999999;
        border: 2px solid rgba(255, 255, 255, 0.3);
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
        max-width: 300px;
        word-wrap: break-word;
        pointer-events: none;
        transition: all 0.3s ease;
    `;
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.opacity = '0';
        notification.style.transform = 'translateX(100%)';
        setTimeout(() => {
            if (notification.parentNode) {
                document.body.removeChild(notification);
            }
        }, 300);
    }, 1000);
}

// Auto Excel download counter for vocabulary management
let newVocabularyCount = 0;
const AUTO_DOWNLOAD_THRESHOLD = 5;

// Load auto download setting from localStorage
function isAutoDownloadEnabled() {
    const setting = localStorage.getItem('cheemsubs_auto_download_excel');
    return setting !== 'false'; // Default to enabled
}

function setAutoDownloadEnabled(enabled) {
    localStorage.setItem('cheemsubs_auto_download_excel', enabled.toString());
}

function resetVocabularyCounter() {
    newVocabularyCount = 0;
    console.log('🔄 Reset vocabulary counter for auto-download');
}

// Vocabulary note functions
async function loadVocabularyNotes() {
    return await window.loadVocabularyNotesFromDB();
}

async function saveVocabularyNotes(notes) {
    return await window.saveVocabularyNotesToDB(notes);
}

async function addVocabularyNote(word, example, meaning) {
    const notes = await loadVocabularyNotes();
    const columns = loadColumnConfig();
    const newNote = { id: Date.now() };
    
    // Initialize all columns with empty values
    columns.forEach(col => {
        newNote[col.id] = '';
    });
    
    // Set legacy values if provided
    if (word !== undefined) newNote.word = word;
    if (example !== undefined) newNote.example = example;
    if (meaning !== undefined) newNote.meaning = meaning;
    
    notes.push(newNote);
    await saveVocabularyNotes(notes);
    
    // Increment counter for auto Excel download (only if enabled)
    if (isAutoDownloadEnabled()) {
        newVocabularyCount++;
        console.log(`📝 Đã thêm từ vựng mới (${newVocabularyCount}/${AUTO_DOWNLOAD_THRESHOLD})`);
        
        // Auto download Excel when reaching threshold
        if (newVocabularyCount >= AUTO_DOWNLOAD_THRESHOLD) {
            await autoDownloadExcelFile(notes);
            newVocabularyCount = 0; // Reset counter
            showNotification(`🎉 Đã lưu ${AUTO_DOWNLOAD_THRESHOLD} từ vựng mới! File Excel đã được tải xuống.`, 'success');
        }
    }
    
    return newNote;
}

// Auto download Excel file when saving vocabulary threshold is reached
async function autoDownloadExcelFile(notes) {
    try {
        const columns = loadColumnConfig();
        
        // Create CSV content for Excel compatibility
        let csvContent = '\uFEFF'; // BOM for UTF-8 encoding
        
        // Add header row
        const headers = columns.map(col => col.name);
        csvContent += headers.join(',') + '\n';
        
        // Add data rows
        notes.forEach((note, index) => {
            const row = columns.map(col => {
                if (col.id === 'index') {
                    return index + 1; // Sequential numbering
                } else if (col.id === 'audio') {
                    // Handle audio column - show timestamp if available
                    return note[col.id] || '';
                } else {
                    // Escape commas and quotes for CSV format
                    let value = (note[col.id] || '').toString();
                    if (value.includes(',') || value.includes('"') || value.includes('\n')) {
                        value = '"' + value.replace(/"/g, '""') + '"';
                    }
                    return value;
                }
            });
            csvContent += row.join(',') + '\n';
        });
        
        // Create download link
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        
        // Generate filename with timestamp
        const now = new Date();
        const timestamp = now.toISOString().slice(0, 19).replace(/[:-]/g, '');
        const filename = `CheemsUbs_Vocabulary_${timestamp}.csv`;
        
        // Create and trigger download
        const downloadLink = document.createElement('a');
        downloadLink.href = url;
        downloadLink.download = filename;
        downloadLink.style.display = 'none';
        document.body.appendChild(downloadLink);
        downloadLink.click();
        document.body.removeChild(downloadLink);
        
        // Clean up URL object
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        
        console.log(`📁 Auto-downloaded Excel file: ${filename} (${notes.length} entries)`);
        
    } catch (error) {
        console.error('❌ Error auto-downloading Excel file:', error);
        showNotification('Lỗi khi tự động tải xuống file Excel', 'error');
    }
}

// Batch localStorage updates for better performance
let pendingUpdates = new Map();
let updateTimer = null;

async function batchUpdateVocabularyNotes() {
    if (pendingUpdates.size === 0) return;
    
    const notes = await loadVocabularyNotes();
    
    // Apply all pending updates
    for (let [id, updates] of pendingUpdates) {
        // Convert to string for consistent comparison with Excel import IDs
        const noteIndex = notes.findIndex(note => String(note.id) === String(id));
        if (noteIndex !== -1) {
            Object.assign(notes[noteIndex], updates);
        }
    }
    
    // Save once for all updates
    await saveVocabularyNotes(notes);
    pendingUpdates.clear();
}

function updateVocabularyNote(id, field, value) {
    // Add to pending updates
    if (!pendingUpdates.has(id)) {
        pendingUpdates.set(id, {});
    }
    pendingUpdates.get(id)[field] = value;
    
    // Clear existing timer and set new one
    clearTimeout(updateTimer);
    updateTimer = setTimeout(batchUpdateVocabularyNotes, 100);
}

async function deleteVocabularyNote(id) {
    const notes = await loadVocabularyNotes();
    // Convert both IDs to string for consistent comparison to handle Excel import IDs
    const filteredNotes = notes.filter(note => String(note.id) !== String(id));
    await saveVocabularyNotes(filteredNotes);
    console.log(`Deleted note with ID: ${id}, remaining notes: ${filteredNotes.length}`);
    
    // Also delete associated video from permanent storage when vocabulary note is deleted
    try {
        await deleteVideoRecord(id);
        console.log(`Deleted associated video for note ID: ${id}`);
    } catch (error) {
        // Video might not exist, which is fine
        console.log(`No video found for note ID: ${id} (this is normal)`);
    }
}

async function resetAllNotes() {
    await saveVocabularyNotes([]);
}

// Column configuration functions
function loadColumnConfig() {
    const saved = localStorage.getItem('vocabularyColumns');
    let columns = saved ? JSON.parse(saved) : [
        { id: 'index', name: 'STT' },
        { id: 'word', name: 'Từ' },
        { id: 'example', name: 'Ví dụ' },
        { id: 'meaning', name: 'Nghĩa' },
        { id: 'audio', name: 'Audio' },
        { id: 'video', name: 'Video' }
    ];
    
    // Auto-upgrade: ensure index column exists at the beginning
    if (!columns.find(col => col.id === 'index')) {
        columns.unshift({ id: 'index', name: 'STT' });
        saveColumnConfig(columns);
    }
    
    // Auto-upgrade: ensure audio column exists
    if (!columns.find(col => col.id === 'audio')) {
        columns.push({ id: 'audio', name: 'Audio' });
        saveColumnConfig(columns);
    }
    
    // Auto-upgrade: ensure video column exists after audio column
    if (!columns.find(col => col.id === 'video')) {
        const audioIndex = columns.findIndex(col => col.id === 'audio');
        if (audioIndex !== -1) {
            // Insert video column right after audio column
            columns.splice(audioIndex + 1, 0, { id: 'video', name: 'Video' });
        } else {
            // If no audio column, add at the end
            columns.push({ id: 'video', name: 'Video' });
        }
        saveColumnConfig(columns);
    }
    
    return columns;
}

function saveColumnConfig(columns) {
    localStorage.setItem('vocabularyColumns', JSON.stringify(columns));
    
    // Trigger real-time sync when column config changes
    if (typeof syncRealTimeVocab === 'function') {
        const currentNotes = loadVocabularyNotes();
        syncRealTimeVocab(currentNotes);
    }
}

function addColumn() {
    const columns = loadColumnConfig();
    const newColumn = {
        id: 'column_' + Date.now(),
        name: 'Cột mới'
    };
    columns.push(newColumn);
    saveColumnConfig(columns);
    return newColumn;
}

function updateColumnName(columnId, newName) {
    // Prevent renaming special columns
    if (columnId === 'index') return;
    
    const columns = loadColumnConfig();
    const columnIndex = columns.findIndex(col => col.id === columnId);
    if (columnIndex !== -1) {
        columns[columnIndex].name = newName;
        saveColumnConfig(columns);
    }
}

async function deleteColumn(columnId) {
    const columns = loadColumnConfig();
    
    // Prevent deletion of special columns
    if (columnId === 'index' || columnId === 'audio' || columnId === 'video') {
        alert('Không thể xóa cột này!');
        return;
    }
    
    if (columns.length <= 2) return; // Keep at least index and one other column
    
    const filteredColumns = columns.filter(col => col.id !== columnId);
    saveColumnConfig(filteredColumns);
    
    // Remove column data from all notes
    const notes = await loadVocabularyNotes();
    const updatedNotes = notes.map(note => {
        const newNote = { ...note };
        delete newNote[columnId];
        return newNote;
    });
    await saveVocabularyNotes(updatedNotes);
}

function copyToClipboard(text) {
    navigator.clipboard.writeText(text).then(() => {
        // Visual feedback
        const notification = document.createElement('div');
        notification.textContent = 'Copied!';
        notification.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: rgba(0, 0, 0, 0.8);
            color: white;
            padding: 8px 16px;
            border-radius: 4px;
            font-size: 14px;
            z-index: 999999999;
            pointer-events: none;
        `;
        document.body.appendChild(notification);
        setTimeout(() => {
            document.body.removeChild(notification);
        }, 1000);
    });
}

// Audio functions for timestamp-based audio playbook
async function saveAudioData(noteId, audioData) {
    const notes = await loadVocabularyNotes();
    const noteIndex = notes.findIndex(note => String(note.id) === String(noteId));
    if (noteIndex !== -1) {
        notes[noteIndex].audio = JSON.stringify(audioData);
        await saveVocabularyNotes(notes);
    }
}

// Image capture functions
async function saveImageData(noteId, imageData) {
    const notes = await loadVocabularyNotes();
    const noteIndex = notes.findIndex(note => String(note.id) === String(noteId));
    if (noteIndex !== -1) {
        notes[noteIndex].image = JSON.stringify(imageData);
        await saveVocabularyNotes(notes);
    }
}

// Function to update only a specific image button without re-rendering entire table
async function updateImageButtonForNote(noteId) {
    const imageBtn = document.querySelector(`[data-note-id="${noteId}"].image-btn`);
    if (!imageBtn) return;
    
    try {
        const imageData = await getImageData(noteId);
        const hasImage = imageData && imageData.dataUrl;
        
        if (hasImage) {
            // Update to view button style
            imageBtn.textContent = '🖼️';
            imageBtn.title = 'Xem video frame đã lưu';
            imageBtn.style.background = '#607d8b';
            imageBtn.onclick = () => viewImageForNote(noteId);
        } else {
            // Update to capture button style
            imageBtn.textContent = '🎬';
            imageBtn.title = 'Chụp khung hình video hiện tại';
            imageBtn.style.background = '#9c27b0';
            imageBtn.onclick = () => captureImageForNote(noteId);
        }
    } catch (error) {
        console.error('Failed to update image button for note:', noteId, error);
    }
}

// Function to add a single row to table DOM without re-rendering entire table
async function addRowToTableDOM(newNote) {
    const tableBody = document.querySelector('#noteTable tbody');
    if (!tableBody) return;
    
    const columns = loadColumnConfig();
    const notes = await loadVocabularyNotes();
    const row = document.createElement('tr');
    
    for (const column of columns) {
        const td = document.createElement('td');
        td.style.cssText = 'border: 1px solid #555; padding: 6px; position: relative;';
        
        const value = newNote[column.id] || '';
        
        if (column.id === 'index') {
            // Show row number
            const noteIndex = notes.length; // New note is at the end
            td.style.cssText += ' text-align: center; font-weight: bold; color: #888; width: 40px; font-family: "DotGothic16", monospace;';
            td.textContent = noteIndex;
        } else if (column.id === 'audio') {
            // Audio column with buttons
            td.style.cssText += ' text-align: center; width: 120px; background: #2a2a2a;';
            
            const audioButton = createAudioButton(newNote.id, null);
            const imageButton = createImageButton(newNote.id, null);
            const uploadButton = createUploadButton(newNote.id, null);
            
            td.appendChild(audioButton);
            td.appendChild(imageButton);
            td.appendChild(uploadButton);
        } else if (column.id === 'video') {
            // Video column with button
            td.style.cssText += ' text-align: center; width: 40px; background: #2a2a2a;';
            
            const videoButton = createVideoButton(newNote.id, null);
            td.appendChild(videoButton);
        } else {
            // Regular editable column
            const textarea = document.createElement('textarea');
            textarea.value = value;
            textarea.style.cssText = `
                width: 100%;
                height: 24px;
                background: transparent;
                border: none;
                color: white;
                resize: none;
                font-family: inherit;
                font-size: 13px;
                padding: 2px;
                overflow: hidden;
            `;
            
            // Auto-resize functionality
            const autoResize = () => {
                textarea.style.height = '24px';
                textarea.style.height = Math.min(textarea.scrollHeight, 120) + 'px';
            };
            
            textarea.addEventListener('input', autoResize);
            textarea.addEventListener('input', () => {
                updateVocabularyNote(newNote.id, column.id, textarea.value);
            });
            
            td.appendChild(textarea);
        }
        
        row.appendChild(td);
    }
    
    // Add delete button column
    const deleteTd = document.createElement('td');
    deleteTd.style.cssText = 'border: 1px solid #555; padding: 4px; text-align: center; width: 35px; background: #2a2a2a;';
    
    const deleteBtn = document.createElement('button');
    deleteBtn.textContent = '❌';
    deleteBtn.style.cssText = `
        background: none;
        border: none;
        color: #ff4444;
        cursor: pointer;
        font-size: 12px;
        padding: 2px 4px;
        border-radius: 2px;
    `;
    deleteBtn.onclick = async () => {
        if (confirm('Xóa dòng này?')) {
            await deleteVocabularyNote(newNote.id);
            row.remove();
            // Update index numbers for remaining rows
            updateIndexNumbers();
        }
    };
    
    deleteTd.appendChild(deleteBtn);
    row.appendChild(deleteTd);
    
    // Add the new row to table
    tableBody.appendChild(row);
    
    // Auto-scroll to bottom to show the new entry
    const tableContainer = document.querySelector('#noteTable').parentElement;
    const noteSheetHeader = document.querySelector('#noteSheetHeader');
    
    setTimeout(() => {
        // Scroll table container to bottom
        if (tableContainer) {
            tableContainer.scrollTop = tableContainer.scrollHeight;
        }
        // Scroll outer vocabulary sheet container to bottom  
        if (noteSheetHeader) {
            noteSheetHeader.scrollTop = noteSheetHeader.scrollHeight;
        }
    }, 100);
}

// Function to update index numbers after deletion
function updateIndexNumbers() {
    const tableBody = document.querySelector('#noteTable tbody');
    if (!tableBody) return;
    
    const rows = tableBody.querySelectorAll('tr');
    rows.forEach((row, index) => {
        const indexCell = row.querySelector('td:first-child');
        if (indexCell && indexCell.textContent.match(/^\d+$/)) {
            indexCell.textContent = index + 1;
        }
    });
}

// Function to update all audio buttons in vocabulary table when loop state changes
async function updateAllAudioButtons() {
    const audioButtons = document.querySelectorAll('.audio-btn');
    const updatePromises = [];
    
    audioButtons.forEach((btn) => {
        const noteId = btn.dataset.noteId;
        if (noteId) {
            updatePromises.push(updateAudioButtonForNote(noteId));
        }
    });
    
    await Promise.all(updatePromises);
}

// Function to update only a specific audio button without re-rendering entire table
async function updateAudioButtonForNote(noteId) {
    const audioBtn = document.querySelector(`[data-note-id="${noteId}"].audio-btn`);
    if (!audioBtn) return;
    
    try {
        const audioData = await getAudioData(noteId);
        const hasAudio = audioData && (audioData.start !== undefined && audioData.end !== undefined);
        
        // Check if currently in loop state (loop is active and completed)
        const isLoopActive = window.manualLoopActive && window.currentLoopStart !== undefined && window.currentLoopEnd !== undefined;
        const loopData = getLoopData();
        
        if (hasAudio) {
            // Update to play/pause button style - Blue for saved timestamp (same logic as createAudioButton)
            audioBtn.textContent = '▶️';
            
            // Check if it's the same video to determine color
            const isSameVideo = isSameVideoAsAudio(audioData);
            const buttonColor = isSameVideo ? '#2196f3' : '#ff9800'; // Blue for same video, Orange for different video
            
            audioBtn.style.background = buttonColor;
            audioBtn.style.transition = 'background-color 0.2s ease';
            audioBtn.title = isSameVideo ? 'Phát timestamp đã lưu' : 'Timestamp từ video khác';
            // Reset disabled state and opacity to make button clickable
            audioBtn.disabled = false;
            audioBtn.style.opacity = '1';
            audioBtn.onclick = () => {
                const video = document.querySelector('video');
                if (video && !video.paused) {
                    video.pause();
                    audioBtn.textContent = '▶️';
                    if (window.currentLoopHandler && !window.manualLoopActive) {
                        cleanupAudioHandlers(video);
                    }
                } else {
                    if (window.audioClickDebounce) {
                        clearTimeout(window.audioClickDebounce);
                    }
                    
                    window.audioClickDebounce = setTimeout(() => {
                        console.log('Playing audio from updated button for note:', noteId);
                        playAudioFromData(audioData);
                        audioBtn.textContent = '⏸️';
                        window.audioClickDebounce = null;
                        
                        // Update other audio buttons in flashcard if multiple exist
                        const flashcardWindow = document.getElementById('flashcardWindow');
                        if (flashcardWindow && flashcardWindow.style.display !== 'none') {
                            // Update all other audio buttons to play state
                            const allAudioBtns = flashcardWindow.querySelectorAll('.audio-btn');
                            allAudioBtns.forEach(btn => {
                                if (btn !== audioBtn && btn.textContent === '⏸️') {
                                    btn.textContent = '▶️';
                                }
                            });
                        }
                    }, 100);
                }
            };
        } else if (loopData || isLoopActive) {
            // No audio data but loop is active - Green save button (ready to save)
            audioBtn.textContent = '💾';
            audioBtn.title = 'Lưu timestamp từ loop đang hoạt động';
            audioBtn.style.background = '#4caf50'; // Green for ready to save
            audioBtn.style.transition = 'background-color 0.2s ease';
            // Reset disabled state and opacity to make button clickable
            audioBtn.disabled = false;
            audioBtn.style.opacity = '1';
            audioBtn.onclick = async () => {
                await saveAudioFromLoop(noteId);
                // After saving, the button will be updated by the logic in createAudioButton
                // Change to blue to indicate saved state
                audioBtn.style.background = '#2196f3';
                audioBtn.textContent = '▶️';
                audioBtn.title = 'Phát timestamp đã lưu';
                // Update onclick handler for play functionality
                audioBtn.onclick = () => {
                    const video = document.querySelector('video');
                    if (video && !video.paused) {
                        video.pause();
                        audioBtn.textContent = '▶️';
                        if (window.currentLoopHandler && !window.manualLoopActive) {
                            cleanupAudioHandlers(video);
                        }
                    } else {
                        if (window.audioClickDebounce) {
                            clearTimeout(window.audioClickDebounce);
                        }
                        
                        window.audioClickDebounce = setTimeout(() => {
                            // Get the updated audio data after saving
                            getAudioData(noteId).then(savedAudioData => {
                                if (savedAudioData) {
                                    playAudioFromData(savedAudioData);
                                    audioBtn.textContent = '⏸️';
                                }
                            });
                            window.audioClickDebounce = null;
                        }, 100);
                    }
                };
            };
        } else {
            // No audio data and no loop - Grey disabled button
            audioBtn.textContent = '💾';
            audioBtn.title = 'Không có loop để lưu';
            audioBtn.style.background = '#666';
            audioBtn.style.opacity = '0.5';
            audioBtn.disabled = true;
            audioBtn.onclick = null;
        }
    } catch (error) {
        console.error('Failed to update audio button for note:', noteId, error);
    }
}

async function getImageData(noteId) {
    const notes = await loadVocabularyNotes();
    const note = notes.find(n => String(n.id) === String(noteId));
    if (!note || !note.image) return null;
    
    try {
        return typeof note.image === 'string' ? JSON.parse(note.image) : note.image;
    } catch (e) {
        return null;
    }
}

async function captureCurrentVideoFrame() {
    return new Promise((resolve, reject) => {
        // Method 1: Capture directly from video element
        function captureVideoElement() {
            const video = document.querySelector('video');
            if (!video) {
                throw new Error('Không tìm thấy video trên trang');
            }
            
            console.log('Capturing video frame directly from video element');
            
            // Create canvas with video dimensions
            const canvas = document.createElement('canvas');
            canvas.width = video.videoWidth || video.offsetWidth;
            canvas.height = video.videoHeight || video.offsetHeight;
            
            const ctx = canvas.getContext('2d');
            
            // Draw current video frame to canvas
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            
            // Convert to data URL
            const dataURL = canvas.toDataURL('image/jpeg', 0.9);
            
            console.log('Video frame captured successfully:', {
                width: canvas.width,
                height: canvas.height,
                currentTime: video.currentTime
            });
            
            return dataURL;
        }
        
        // Method 2: Use html2canvas to capture only video area
        function captureVideoAreaWithHtml2Canvas() {
            const video = document.querySelector('video');
            if (!video) {
                throw new Error('Không tìm thấy video trên trang');
            }
            
            console.log('Capturing video area with html2canvas');
            
            return html2canvas(video, {
                useCORS: true,
                allowTaint: false,
                scale: 1,
                logging: false,
                timeout: 5000,
                backgroundColor: '#000000',
                onclone: function(clonedDoc) {
                    // Hide all overlays and UI elements in the cloned document
                    const overlays = clonedDoc.querySelectorAll('[id*="noteSheet"], [id*="subtitle"], [class*="overlay"], [class*="controls"]');
                    overlays.forEach(overlay => {
                        overlay.style.display = 'none';
                    });
                }
            }).then(canvas => {
                const dataURL = canvas.toDataURL('image/jpeg', 0.9);
                console.log('html2canvas video capture success');
                return dataURL;
            });
        }
        
        // Method 3: Fallback with video metadata
        function createVideoInfoImage() {
            const video = document.querySelector('video');
            const canvas = document.createElement('canvas');
            canvas.width = 640;
            canvas.height = 360;
            const ctx = canvas.getContext('2d');
            
            // Black background
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            
            // Add video info
            ctx.fillStyle = '#ffffff';
            ctx.font = '20px Arial';
            ctx.textAlign = 'center';
            
            const currentTime = video ? video.currentTime : 0;
            const duration = video ? video.duration : 0;
            
            ctx.fillText('📹 Video Frame Capture', canvas.width/2, canvas.height/2 - 40);
            ctx.fillText(`Time: ${currentTime.toFixed(1)}s / ${duration.toFixed(1)}s`, canvas.width/2, canvas.height/2);
            ctx.fillText(`URL: ${window.location.href}`, canvas.width/2, canvas.height/2 + 40);
            ctx.fillText(`Captured: ${new Date().toLocaleString()}`, canvas.width/2, canvas.height/2 + 80);
            
            return canvas.toDataURL('image/jpeg', 0.9);
        }
        
        // Try methods in order
        try {
            // Method 1: Direct video capture
            const dataURL = captureVideoElement();
            resolve(dataURL);
        } catch (error1) {
            console.warn('Direct video capture failed:', error1);
            
            // Method 2: html2canvas video area
            if (window.html2canvas) {
                captureVideoAreaWithHtml2Canvas()
                    .then(dataURL => resolve(dataURL))
                    .catch(error2 => {
                        console.warn('html2canvas video capture failed:', error2);
                        
                        // Method 3: Fallback
                        try {
                            const dataURL = createVideoInfoImage();
                            console.log('Using video info fallback');
                            resolve(dataURL);
                        } catch (error3) {
                            console.error('All video capture methods failed:', error3);
                            reject(new Error('Không thể chụp ảnh video. Vui lòng đảm bảo video đang phát.'));
                        }
                    });
            } else {
                // Method 3: Fallback
                try {
                    const dataURL = createVideoInfoImage();
                    console.log('Using video info fallback');
                    resolve(dataURL);
                } catch (error3) {
                    console.error('All video capture methods failed:', error3);
                    reject(new Error('Không thể chụp ảnh video. Vui lòng đảm bảo video đang phát.'));
                }
            }
        }
    });
}

async function saveImageToLocalFolder(imageData, filename) {
    // Create a download link to save the image
    const link = document.createElement('a');
    link.download = filename;
    link.href = imageData;
    
    // Trigger download
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    // Show instruction to user about moving the file
    const notification = document.createElement('div');
    notification.innerHTML = `
        <div style="text-align: center; color: #fff; padding: 20px; line-height: 1.5;">
            <div style="font-size: 18px; margin-bottom: 10px;">🎬 Video frame đã được tải xuống!</div>
            <div style="font-size: 14px; margin-bottom: 8px;">Hãy di chuyển file <strong>${filename}</strong></div>
            <div style="font-size: 14px; margin-bottom: 8px;">vào thư mục: <strong>D:\\cheemsub images\\</strong></div>
            <div style="font-size: 12px; color: #ccc;">(Tạo thư mục nếu chưa có)</div>
        </div>
    `;
    notification.style.cssText = `
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        background: rgba(0, 0, 0, 0.9);
        color: white;
        padding: 20px;
        border-radius: 8px;
        font-size: 14px;
        z-index: 999999999;
        pointer-events: none;
        border: 2px solid #4caf50;
        box-shadow: 0 4px 20px rgba(0,0,0,0.5);
    `;
    document.body.appendChild(notification);
    setTimeout(() => {
        document.body.removeChild(notification);
    }, 5000);
}

// Load html2canvas library if not already loaded
function loadHtml2Canvas() {
    return new Promise((resolve, reject) => {
        if (window.html2canvas) {
            console.log('html2canvas already loaded');
            resolve();
            return;
        }
        
        console.log('Loading html2canvas library...');
        const script = document.createElement('script');
        script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
        script.onload = () => {
            console.log('html2canvas loaded successfully');
            // Wait a bit for the library to initialize
            setTimeout(() => {
                if (window.html2canvas) {
                    resolve();
                } else {
                    reject(new Error('html2canvas failed to initialize'));
                }
            }, 100);
        };
        script.onerror = () => {
            console.error('Failed to load html2canvas from CDN');
            reject(new Error('Failed to load html2canvas'));
        };
        
        // Add timeout for loading
        setTimeout(() => {
            if (!window.html2canvas) {
                reject(new Error('html2canvas loading timeout'));
            }
        }, 10000); // 10 second timeout
        
        document.head.appendChild(script);
    });
}

// Enhanced screenshot storage system
async function initScreenshotStorage() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('CheemsScreenshots', 1);
        
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
        
        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            
            // Create screenshots store
            if (!db.objectStoreNames.contains('screenshots')) {
                const screenshotsStore = db.createObjectStore('screenshots', { keyPath: 'id' });
                screenshotsStore.createIndex('noteId', 'noteId');
                screenshotsStore.createIndex('timestamp', 'timestamp');
                screenshotsStore.createIndex('url', 'originalUrl');
                screenshotsStore.createIndex('videoTime', 'videoCurrentTime');
            }
            
            // Create screenshot preferences store
            if (!db.objectStoreNames.contains('preferences')) {
                const prefsStore = db.createObjectStore('preferences', { keyPath: 'key' });
            }
        };
    });
}

async function saveScreenshotToStorage(noteId, imageData) {
    const db = await initScreenshotStorage();
    
    const screenshotId = `screenshot_${noteId}_${Date.now()}`;
    const video = document.querySelector('video');
    
    const screenshotRecord = {
        id: screenshotId,
        noteId: noteId,
        imageData: imageData.dataUrl,
        timestamp: new Date().toISOString(),
        originalUrl: window.location.href,
        pageTitle: document.title,
        videoCurrentTime: video ? video.currentTime : 0,
        videoDuration: video ? video.duration : 0,
        filename: imageData.filename,
        size: imageData.dataUrl.length,
        source: 'video_screenshot'
    };
    
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['screenshots'], 'readwrite');
        const store = transaction.objectStore('screenshots');
        const request = store.add(screenshotRecord);
        
        request.onsuccess = () => {
            console.log('Screenshot saved to dedicated storage:', screenshotId);
            resolve(screenshotId);
        };
        request.onerror = () => reject(request.error);
    });
}

async function getScreenshotsForNote(noteId) {
    const db = await initScreenshotStorage();
    
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['screenshots'], 'readonly');
        const store = transaction.objectStore('screenshots');
        const index = store.index('noteId');
        const request = index.getAll(noteId);
        
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function deleteScreenshot(screenshotId) {
    const db = await initScreenshotStorage();
    
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['screenshots'], 'readwrite');
        const store = transaction.objectStore('screenshots');
        const request = store.delete(screenshotId);
        
        request.onsuccess = () => resolve(true);
        request.onerror = () => reject(request.error);
    });
}

async function getScreenshotPreference(key) {
    try {
        const db = await initScreenshotStorage();
        
        return new Promise((resolve, reject) => {
            const transaction = db.transaction(['preferences'], 'readonly');
            const store = transaction.objectStore('preferences');
            const request = store.get(key);
            
            request.onsuccess = () => {
                const result = request.result;
                resolve(result ? result.value : null);
            };
            request.onerror = () => reject(request.error);
        });
    } catch (error) {
        console.warn('Failed to get screenshot preference:', error);
        return null;
    }
}

async function setScreenshotPreference(key, value) {
    const db = await initScreenshotStorage();
    
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(['preferences'], 'readwrite');
        const store = transaction.objectStore('preferences');
        const request = store.put({ key, value });
        
        request.onsuccess = () => resolve(true);
        request.onerror = () => reject(request.error);
    });
}

function showScreenshotSuccessNotification(imageData, filename) {
    const notification = document.createElement('div');
    notification.innerHTML = `
        <div style="text-align: center; color: #fff; padding: 20px; line-height: 1.5;">
            <div style="font-size: 18px; margin-bottom: 10px;">📸 Screenshot saved successfully!</div>
            <div style="font-size: 14px; margin-bottom: 8px;">💾 <strong>Primary storage:</strong> IndexedDB</div>
            <div style="font-size: 14px; margin-bottom: 8px;">📁 <strong>Backup file:</strong> ${filename}</div>
            <div style="font-size: 12px; color: #4CAF50;">✅ Available in flashcard and note sheet</div>
        </div>
    `;
    notification.style.cssText = `
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        background: rgba(0, 0, 0, 0.9);
        color: white;
        padding: 20px;
        border-radius: 8px;
        font-size: 14px;
        z-index: 999999999;
        pointer-events: none;
        border: 2px solid #4caf50;
        box-shadow: 0 4px 20px rgba(0,0,0,0.5);
        min-width: 300px;
    `;
    document.body.appendChild(notification);
    setTimeout(() => {
        if (notification.parentElement) {
            document.body.removeChild(notification);
        }
    }, 4000);
}

async function getAudioData(noteId) {
    const notes = await loadVocabularyNotes();
    // Convert to string for consistent comparison with Excel import IDs
    const note = notes.find(n => String(n.id) === String(noteId));
    if (!note || !note.audio) return null;
    
    try {
        return typeof note.audio === 'string' ? JSON.parse(note.audio) : note.audio;
    } catch (e) {
        return null;
    }
}

function getCurrentVideoData() {
    const video = document.querySelector('video');
    if (!video) return null;
    
    return {
        url: window.location.href.split('?')[0], // Save base URL without query parameters
        currentTime: video.currentTime,
        videoElement: video
    };
}

function getLoopData() {
    // Check if loop data is available in global variables
    if (window.currentLoopStart !== undefined && window.currentLoopEnd !== undefined) {
        return {
            start: window.currentLoopStart,
            end: window.currentLoopEnd,
            url: window.location.href.split('?')[0] // Save base URL without query parameters
        };
    }
    
    return null;
}

function isSameVideoAsAudio(audioData) {
    if (!audioData || !audioData.url) return false;
    
    const currentUrl = window.location.href;
    const currentBaseUrl = currentUrl.split('?')[0];
    const audioBaseUrl = audioData.url.split('?')[0];
    
    let isSameVideo = currentBaseUrl === audioBaseUrl;
    
    // For YouTube, also check video ID
    if (!isSameVideo && (currentUrl.includes('youtube.com') || currentUrl.includes('youtu.be'))) {
        const getCurrentVideoId = (url) => {
            const match = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\n?#]+)/);
            return match ? match[1] : null;
        };
        
        const currentVideoId = getCurrentVideoId(currentUrl);
        const audioVideoId = getCurrentVideoId(audioData.url);
        
        if (currentVideoId && audioVideoId && currentVideoId === audioVideoId) {
            isSameVideo = true;
        }
    }
    
    return isSameVideo;
}

// Flashcard System Functions
let currentFlashcardIndex = 0;
let flashcardNotes = [];

async function openFlashcard() {
    const notes = await loadVocabularyNotes();
    if (notes.length === 0) {
        alert('Không có notes để tạo flashcard!');
        return;
    }
    
    // Clean up any active loop state when opening flashcard to prevent conflicts
    const mainVideo = document.querySelector('video');
    if (mainVideo) {
        cleanupAudioHandlers(mainVideo);
    }
    
    flashcardNotes = notes;
    currentFlashcardIndex = 0;
    
    // Always create a fresh flashcard window to avoid UI conflicts
    const flashcardWindow = createFlashcardWindow();
    
    flashcardWindow.style.display = 'block';
    renderFlashcard();
}

// Function to completely clean up flashcard elements to prevent UI conflicts
function cleanupFlashcardElements() {
    // Remove existing flashcard window if any
    const existingWindow = document.getElementById('flashcardWindow');
    if (existingWindow) {
        existingWindow.remove();
    }
    
    // Remove any duplicate CSS styles
    const existingStyles = document.getElementById('flashcardStyles');
    if (existingStyles) {
        existingStyles.remove();
    }
    
    // Clean up any orphaned flashcard list windows
    const existingListWindow = document.getElementById('flashcardListWindow');
    if (existingListWindow) {
        existingListWindow.remove();
    }
    
    // Clean up any event listeners or timers that might be hanging around
    if (window.flashcardVideoCleanup) {
        window.flashcardVideoCleanup();
        window.flashcardVideoCleanup = null;
    }
    
    if (window.flashcardRenderDebounce) {
        clearTimeout(window.flashcardRenderDebounce);
        window.flashcardRenderDebounce = null;
    }
    
    console.log('✅ Flashcard elements cleaned up completely');
}

function createFlashcardWindow() {
    // Clean up any existing flashcard elements first to prevent conflicts
    cleanupFlashcardElements();
    
    // Add CSS for card flip animation and font toolbar (only if not already exists)
    let flashcardStyles = document.getElementById('flashcardStyles');
    if (!flashcardStyles) {
        flashcardStyles = document.createElement('style');
        flashcardStyles.id = 'flashcardStyles';
        flashcardStyles.textContent = `
        @keyframes cardFlipIn {
            0% { transform: rotateY(-90deg) scale(0.8); opacity: 0; }
            50% { transform: rotateY(0deg) scale(1.05); opacity: 0.8; }
            100% { transform: rotateY(0deg) scale(1); opacity: 1; }
        }
        
        @keyframes cardFlipOut {
            0% { transform: rotateY(0deg) scale(1); opacity: 1; }
            50% { transform: rotateY(90deg) scale(0.8); opacity: 0.8; }
            100% { transform: rotateY(90deg) scale(0.8); opacity: 0; }
        }
        
        @keyframes cardFadeOut {
            0% { opacity: 1; transform: scale(1); }
            100% { opacity: 0; transform: scale(0.95); }
        }
        
        @keyframes cardSlideOut {
            0% { transform: translateX(0) scale(1); opacity: 1; }
            100% { transform: translateX(-100%) scale(0.9); opacity: 0; }
        }
        
        @keyframes cardZoomOut {
            0% { transform: scale(1) rotate(0deg); opacity: 1; }
            100% { transform: scale(0.3) rotate(15deg); opacity: 0; }
        }
        
        .flashcard-content-area {
            animation: cardFlipIn 0.6s ease-out;
        }
        
        .flashcard-content-area.flipping-out {
            animation: cardFlipOut 0.3s ease-in;
        }
        
        .flashcard-content-area.fading-out {
            animation: cardFadeOut 0.3s ease-in;
        }
        
        .flashcard-content-area.sliding-out {
            animation: cardSlideOut 0.3s ease-in;
        }
        
        .flashcard-content-area.zooming-out {
            animation: cardZoomOut 0.3s ease-in;
        }
        
        /* Hide scrollbar for webkit browsers (Chrome, Safari) */
        #cardBack::-webkit-scrollbar {
            display: none;
        }
        
        .flashcard-field {
            background: rgba(74, 74, 106, 0.8);
            border: 1px solid #666;
            border-radius: 8px;
            margin-bottom: 16px;
            padding: 16px;
            backdrop-filter: blur(10px);
            transition: all 0.3s ease;
            position: relative;
            overflow: hidden;
        }
        
        .flashcard-field:hover {
            transform: translateY(-2px);
            box-shadow: 0 8px 25px rgba(156, 39, 176, 0.3);
            border-color: rgba(156, 39, 176, 0.6);
        }
        
        .flashcard-field::before {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            width: 4px;
            height: 100%;
            background: linear-gradient(45deg, #9c27b0, #2196f3);
            border-radius: 0 2px 2px 0;
        }
        
        .field-label {
            font-size: 12px;
            color: #64b5f6;
            margin-bottom: 8px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }
        
        .field-content {
            font-size: 16px;
            color: white;
            line-height: 1.5;
            word-wrap: break-word;
            word-break: break-word;
            overflow-wrap: break-word;
            white-space: pre-wrap;
            max-width: 100%;
            position: relative;
            box-sizing: border-box;
        }
        
        .field-content[contenteditable="true"] {
            border: 1px dashed rgba(156, 39, 176, 0.5);
            border-radius: 4px;
            padding: 4px 8px;
            background: rgba(0, 0, 0, 0.3);
            outline: none;
            transition: all 0.3s ease;
        }
        
        .field-content[contenteditable="true"]:focus {
            border-color: #9c27b0;
            background: rgba(156, 39, 176, 0.1);
            box-shadow: 0 0 10px rgba(156, 39, 176, 0.3);
        }
        
        .font-toolbar {
            position: absolute;
            top: -40px;
            left: 0;
            background: rgba(0, 0, 0, 0.9);
            border: 1px solid #444;
            border-radius: 6px;
            padding: 4px;
            display: none;
            gap: 4px;
            z-index: 1000000002;
            backdrop-filter: blur(10px);
            box-shadow: 0 4px 15px rgba(0, 0, 0, 0.4);
        }
        
        .font-toolbar.active {
            display: flex;
        }
        
        .font-btn {
            background: #333;
            color: white;
            border: none;
            padding: 4px 8px;
            border-radius: 4px;
            cursor: pointer;
            font-size: 12px;
            transition: all 0.2s ease;
            min-width: 24px;
            height: 24px;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        
        .font-btn:hover {
            background: #555;
            transform: scale(1.1);
        }
        
        .font-btn.active {
            background: #9c27b0;
            color: white;
        }
        
        .font-size-input {
            background: #333;
            color: white;
            border: 1px solid #555;
            border-radius: 4px;
            width: 40px;
            height: 24px;
            text-align: center;
            font-size: 12px;
        }
        
        .color-input {
            width: 24px;
            height: 24px;
            border: none;
            border-radius: 4px;
            cursor: pointer;
            padding: 0;
        }
    `;
        document.head.appendChild(flashcardStyles);
        console.log('✅ Flashcard CSS styles added to document head');
    }

    const flashcardWindow = document.createElement('div');
    flashcardWindow.id = 'flashcardWindow';
    flashcardWindow.style.cssText = `
        position: fixed;
        top: 10%;
        left: 50%;
        transform: translateX(-50%);
        width: 950px;
        height: 600px;
        background: url('${chrome.runtime.getURL('stickers/flashcard.png')}') center center no-repeat;
        background-size: cover;
        border: none;
        border-radius: 20px;
        padding: 0;
        z-index: 1000000000;
        display: none;
        color: white;
        font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
        overflow: hidden;
        resize: both;
        min-width: 750px;
        min-height: 450px;
        max-width: 95vw;
        max-height: 90vh;
        display: flex;
        flex-direction: column;
        box-shadow: none;
    `;
    
    flashcardWindow.innerHTML = `
        <!-- Header with progress indicator -->
        <div style="
            padding: 12px 20px;
            background: transparent;
            border-bottom: 1px solid rgba(255, 255, 255, 0.1);
            display: flex;
            justify-content: space-between;
            align-items: center;
            min-height: 48px;
        ">
            <div style="display: flex; align-items: center; gap: 10px;">
                <div style="font-size: 16px;">🎴</div>
                <div style="font-weight: 600; font-size: 14px;">Flashcard Mode</div>
                <div id="flashcardProgress" style="
                    background: rgba(255, 255, 255, 0.2);
                    border-radius: 8px;
                    height: 5px;
                    width: 100px;
                    overflow: hidden;
                ">
                    <div id="flashcardProgressBar" style="
                        background: linear-gradient(90deg, #4caf50, #2196f3);
                        height: 100%;
                        width: 0%;
                        transition: width 0.5s ease;
                        border-radius: 8px;
                    "></div>
                </div>
            </div>
            
            <div style="display: flex; align-items: center; gap: 6px;">
                <!-- Animation dropdown button -->
                <div style="position: relative; display: flex; gap: 8px;">
                    <button id="fontSettingsBtn" style="
                        background: rgba(255, 255, 255, 0.15);
                        border: 1px solid rgba(255, 255, 255, 0.3);
                        color: white;
                        padding: 4px 8px;
                        border-radius: 6px;
                        cursor: pointer;
                        font-size: 11px;
                        display: flex;
                        align-items: center;
                        gap: 3px;
                        transition: all 0.3s ease;
                        white-space: nowrap;
                    ">🎨 Font ▼</button>
                    <div id="fontSettingsDropdown" style="
                        position: absolute;
                        top: 100%;
                        left: 0;
                        background: rgba(30, 30, 30, 0.95);
                        border: 1px solid rgba(255, 255, 255, 0.2);
                        border-radius: 8px;
                        padding: 12px;
                        min-width: 300px;
                        z-index: 10000;
                        display: none;
                        backdrop-filter: blur(10px);
                        box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
                    ">
                        <!-- Font Family -->
                        <div style="margin-bottom: 12px;">
                            <label style="display: block; color: #ccc; font-size: 11px; margin-bottom: 4px;">Font Family:</label>
                            <select id="fontFamily" style="
                                width: 100%;
                                background: rgba(40, 40, 40, 0.9);
                                border: 1px solid rgba(255, 255, 255, 0.2);
                                color: white;
                                padding: 4px;
                                border-radius: 4px;
                                font-size: 11px;
                            ">
                                <option value="Kosugi Maru">Kosugi Maru</option>
                                <option value="Adobe Kaiti Std">Adobe Kaiti</option>
                                <option value="Adobe Fangsong Std">Adobe Fangsong</option>
                                <option value="Yuji Mai">Yuji Mai</option>
                                <option value="Cherry Bomb One">Cherry Bomb One</option>
                                <option value="RocknRoll One">RocknRoll One</option>
                                <option value="Zen Kurenaido">Zen Kurenaido</option>
                                <option value="Stick">Stick</option>
                                <option value="Yuji Syuku">Yuji Syuku</option>
                                <option value="Zen Maru Gothic">Zen Maru Gothic</option>
                                <option value="Kiwi Maru">Kiwi Maru</option>
                                <option value="New Tegomin">New Tegomin</option>
                                <option value="Kaisei HarunoUmi">Kaisei HarunoUmi</option>
                                <option value="DotGothic16">DotGothic16</option>
                                <option value="Yusei Magic">Yusei Magic</option>
                                <option value="Hachi Maru Pop">Hachi Maru Pop</option>
                            </select>
                        </div>
                        
                        <!-- Font Size -->
                        <div style="margin-bottom: 12px;">
                            <label style="display: block; color: #ccc; font-size: 11px; margin-bottom: 4px;">Font Size: <span id="fontSizeValue">18px</span></label>
                            <input type="range" id="fontSize" min="12" max="36" value="18" style="
                                width: 100%;
                                background: transparent;
                            ">
                        </div>
                        
                        <!-- Text Color -->
                        <div style="margin-bottom: 12px;">
                            <label style="display: block; color: #ccc; font-size: 11px; margin-bottom: 4px;">Text Color:</label>
                            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                                <div class="color-option" data-color="#4CAF50" style="width: 20px; height: 20px; background: #4CAF50; border-radius: 3px; cursor: pointer; border: 2px solid white;"></div>
                                <div class="color-option" data-color="#2196F3" style="width: 20px; height: 20px; background: #2196F3; border-radius: 3px; cursor: pointer; border: 2px solid transparent;"></div>
                                <div class="color-option" data-color="#FF9800" style="width: 20px; height: 20px; background: #FF9800; border-radius: 3px; cursor: pointer; border: 2px solid transparent;"></div>
                                <div class="color-option" data-color="#F44336" style="width: 20px; height: 20px; background: #F44336; border-radius: 3px; cursor: pointer; border: 2px solid transparent;"></div>
                                <div class="color-option" data-color="#9C27B0" style="width: 20px; height: 20px; background: #9C27B0; border-radius: 3px; cursor: pointer; border: 2px solid transparent;"></div>
                                <div class="color-option" data-color="#FFFFFF" style="width: 20px; height: 20px; background: #FFFFFF; border-radius: 3px; cursor: pointer; border: 2px solid transparent;"></div>
                                <div class="color-option" data-color="#000000" style="width: 20px; height: 20px; background: #000000; border-radius: 3px; cursor: pointer; border: 2px solid transparent;"></div>
                                <div class="color-option" data-color="#FFEB3B" style="width: 20px; height: 20px; background: #FFEB3B; border-radius: 3px; cursor: pointer; border: 2px solid transparent;"></div>
                            </div>
                        </div>
                        
                        <!-- Text Shadow/Stroke -->
                        <div style="margin-bottom: 12px;">
                            <label style="display: block; color: #ccc; font-size: 11px; margin-bottom: 4px;">Text Shadow: <span id="shadowValue">2px</span></label>
                            <input type="range" id="textShadow" min="0" max="8" value="2" style="
                                width: 100%;
                                background: transparent;
                            ">
                        </div>
                        
                        <!-- Font Weight -->
                        <div style="margin-bottom: 8px;">
                            <label style="display: block; color: #ccc; font-size: 11px; margin-bottom: 4px;">Font Weight:</label>
                            <select id="fontWeight" style="
                                width: 100%;
                                background: rgba(40, 40, 40, 0.9);
                                border: 1px solid rgba(255, 255, 255, 0.2);
                                color: white;
                                padding: 4px;
                                border-radius: 4px;
                                font-size: 11px;
                            ">
                                <option value="normal">Normal</option>
                                <option value="bold" selected>Bold</option>
                                <option value="bolder">Bolder</option>
                                <option value="lighter">Lighter</option>
                            </select>
                        </div>
                    </div>
                    <button id="columnDisplayBtn" style="
                        background: rgba(255, 255, 255, 0.15);
                        border: 1px solid rgba(255, 255, 255, 0.3);
                        color: white;
                        padding: 4px 8px;
                        border-radius: 6px;
                        cursor: pointer;
                        font-size: 11px;
                        display: flex;
                        align-items: center;
                        gap: 3px;
                        transition: all 0.3s ease;
                        white-space: nowrap;
                    ">📋 Cột hiển thị ▼</button>
                    <div id="columnDisplayDropdown" style="
                        position: absolute;
                        top: 100%;
                        left: 0;
                        background: rgba(30, 30, 30, 0.95);
                        border: 1px solid rgba(255, 255, 255, 0.2);
                        border-radius: 8px;
                        padding: 8px 0;
                        min-width: 160px;
                        z-index: 10000;
                        display: none;
                        backdrop-filter: blur(10px);
                        box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
                    ">
                        <!-- Column options will be populated dynamically -->
                    </div>
                    
                    <button id="animationDropdownBtn" style="
                        background: rgba(255, 255, 255, 0.15);
                        border: 1px solid rgba(255, 255, 255, 0.3);
                        color: white;
                        padding: 4px 8px;
                        border-radius: 6px;
                        cursor: pointer;
                        font-size: 11px;
                        display: flex;
                        align-items: center;
                        gap: 3px;
                        transition: all 0.3s ease;
                        white-space: nowrap;
                    ">🎭 Animation ▼</button>
                    <div id="animationDropdown" style="
                        position: absolute;
                        top: 100%;
                        left: 0;
                        background: rgba(30, 30, 30, 0.95);
                        border: 1px solid rgba(255, 255, 255, 0.2);
                        border-radius: 8px;
                        padding: 8px 0;
                        min-width: 140px;
                        z-index: 10000;
                        display: none;
                        backdrop-filter: blur(10px);
                        box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
                    ">
                        <div class="animation-option" data-animation="none" style="
                            padding: 8px 12px;
                            cursor: pointer;
                            font-size: 12px;
                            color: #ccc;
                            transition: background 0.2s ease;
                        ">None</div>
                        <div class="animation-option" data-animation="flip" style="
                            padding: 8px 12px;
                            cursor: pointer;
                            font-size: 12px;
                            color: #ccc;
                            transition: background 0.2s ease;
                        ">Flip</div>
                        <div class="animation-option" data-animation="fade" style="
                            padding: 8px 12px;
                            cursor: pointer;
                            font-size: 12px;
                            color: #ccc;
                            transition: background 0.2s ease;
                        ">Fade</div>
                        <div class="animation-option" data-animation="slide" style="
                            padding: 8px 12px;
                            cursor: pointer;
                            font-size: 12px;
                            color: #ccc;
                            transition: background 0.2s ease;
                        ">Slide</div>
                        <div class="animation-option" data-animation="zoom" style="
                            padding: 8px 12px;
                            cursor: pointer;
                            font-size: 12px;
                            color: #ccc;
                            transition: background 0.2s ease;
                        ">Zoom</div>
                    </div>
                </div>
                

                
                <span id="flashcardCounter" style="
                    background: rgba(255, 255, 255, 0.1);
                    padding: 3px 10px;
                    border-radius: 10px;
                    font-size: 13px;
                    font-weight: 500;
                    white-space: nowrap;
                ">1 / 1</span>
            </div>
        </div>

        <!-- Single flip card container -->
        <div style="flex: 1; padding: 24px; perspective: 1000px; display: flex; align-items: center; justify-content: center;">
            <div id="flipCardContainer" style="
                width: 100%;
                height: 100%;
                position: relative;
                transform-style: preserve-3d;
                transition: transform 0.6s;
                cursor: pointer;
                border-radius: 12px;
            ">
                <!-- Front face: Video -->
                <div id="cardFront" style="
                    position: absolute;
                    width: 100%;
                    height: 100%;
                    backface-visibility: hidden;
                    border-radius: 12px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    background: none;
                ">
                    <div id="flashcardVideo" style="
                        width: 70%;
                        height: 50%;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        margin-top: -10%;
                        box-sizing: border-box;
                    ">
                        <!-- Video content will be rendered here -->
                    </div>
                </div>
                
                <!-- Back face: Text content -->
                <div id="cardBack" style="
                    position: absolute;
                    width: 100%;
                    height: 100%;
                    backface-visibility: hidden;
                    transform: rotateY(180deg);
                    border-radius: 12px;
                    padding: 40px 60px;
                    overflow-y: auto;
                    background: transparent;
                    box-sizing: border-box;
                    scrollbar-width: none; /* Firefox */
                    -ms-overflow-style: none; /* Internet Explorer 10+ */
                ">
                    <div id="flashcardContent" style="
                        font-family: Kosugi Maru;
                        color: white;
                        font-weight: bold;
                        text-shadow: 
                            -1px -1px 0 #000,
                             1px -1px 0 #000,
                            -1px  1px 0 #000,
                             1px  1px 0 #000;
                        font-size: 16px;
                        line-height: 1.6;
                        text-align: center;
                        width: 100%;
                        min-height: 100%;
                        display: flex;
                        flex-direction: column;
                        justify-content: flex-start;
                        align-items: center;
                        padding-top: 20px;
                        word-wrap: break-word;
                        word-break: break-word;
                        overflow-wrap: break-word;
                        white-space: pre-wrap;
                        box-sizing: border-box;
                    ">
                        <!-- Text content will be rendered here -->
                    </div>
                </div>
            </div>
        </div>
        
        <!-- Control panel -->
        <div style="
            padding: 12px 20px;
            background: transparent;
            border-top: 1px solid rgba(255, 255, 255, 0.1);
            flex-shrink: 0;
            border-radius: 0 0 20px 20px;
        ">
            <div style="display: flex; justify-content: center; align-items: center; gap: 16px;">
                <button id="flashcardListBtn" style="
                    background: transparent;
                    color: white;
                    border: none;
                    padding: 8px;
                    border-radius: 8px;
                    cursor: pointer;
                    transition: all 0.2s ease;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    width: 40px;
                    height: 40px;
                " title="Flashcard List">
                    <img src="${getCachedImageURL('stickers/list.png')}" style="width: 28px; height: 28px; pointer-events: none;" alt="list">
                </button>
                
                <button id="prevFlashcard" style="
                    background: transparent;
                    color: white;
                    border: none;
                    padding: 8px;
                    border-radius: 8px;
                    cursor: pointer;
                    transition: all 0.2s ease;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    width: 40px;
                    height: 40px;
                " title="Previous Card">
                    <img src="${getCachedImageURL('stickers/previous card.png')}" style="width: 28px; height: 28px; pointer-events: none;" alt="previous">
                </button>
                
                <button id="nextFlashcard" style="
                    background: transparent;
                    color: white;
                    border: none;
                    padding: 8px;
                    border-radius: 8px;
                    cursor: pointer;
                    transition: all 0.2s ease;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    width: 40px;
                    height: 40px;
                " title="Next Card">
                    <img src="${getCachedImageURL('stickers/next card.png')}" style="width: 28px; height: 28px; pointer-events: none;" alt="next">
                </button>
                
                <button id="editModeToggle" style="
                    background: transparent;
                    color: white;
                    border: none;
                    padding: 8px;
                    border-radius: 8px;
                    cursor: pointer;
                    transition: all 0.2s ease;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    width: 40px;
                    height: 40px;
                " title="Edit Mode">
                    <img src="${getCachedImageURL('stickers/edit.png')}" style="width: 28px; height: 28px; pointer-events: none;" alt="edit">
                </button>
                
                <button id="closeFlashcard" style="
                    background: transparent;
                    color: white;
                    border: none;
                    padding: 8px;
                    border-radius: 8px;
                    cursor: pointer;
                    transition: all 0.2s ease;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    width: 40px;
                    height: 40px;
                " onmouseover="this.style.background='rgba(255,255,255,0.1)'" onmouseout="this.style.background='transparent'"><img src="${getCachedImageURL('stickers/close.png')}" style="width: 20px; height: 20px;" alt="close" class="close-icon"></button>
            </div>
        </div>
    `;
    
    document.body.appendChild(flashcardWindow);
    
    // Add hover effects to flashcard control buttons
    const flashcardButtons = flashcardWindow.querySelectorAll('#flashcardListBtn, #prevFlashcard, #nextFlashcard, #editModeToggle, #closeFlashcard');
    
    flashcardButtons.forEach(button => {
        button.addEventListener('mouseenter', function() {
            this.style.background = 'rgba(255, 255, 255, 0.1)';
            this.style.transform = 'scale(1.1)';
            const img = this.querySelector('img');
            if (img) img.style.opacity = '0.8';
        });
        
        button.addEventListener('mouseleave', function() {
            this.style.background = 'transparent';
            this.style.transform = 'scale(1)';
            const img = this.querySelector('img');
            if (img) img.style.opacity = '1';
        });
        
        button.addEventListener('click', function() {
            this.style.transform = 'scale(0.95)';
            setTimeout(() => {
                this.style.transform = 'scale(1.1)';
            }, 150);
        });
    });
    
    // Run the general fix function as backup
    fixButtonImages(flashcardWindow);
    
    // Add flip card functionality
    let isFlipped = false;
    const flipCardContainer = document.getElementById('flipCardContainer');
    if (flipCardContainer) {
        flipCardContainer.addEventListener('click', (e) => {
            // Don't flip if clicking on buttons or audio controls
            if (e.target.closest('button') || e.target.closest('#flashcardAudioBtn')) {
                return;
            }
            
            // Don't flip if in edit mode
            if (isEditMode) {
                return;
            }
            
            isFlipped = !isFlipped;
            if (isFlipped) {
                flipCardContainer.style.transform = 'rotateY(180deg)';
            } else {
                flipCardContainer.style.transform = 'rotateY(0deg)';
            }
        });
    }
    
    // Add event listeners with flip animation
    document.getElementById('prevFlashcard').addEventListener('click', () => {
        if (currentFlashcardIndex > 0) {
            currentFlashcardIndex--;
            // Reset flip state when changing cards
            isFlipped = false;
            if (flipCardContainer) {
                flipCardContainer.style.transform = 'rotateY(0deg)';
            }
            renderFlashcardWithAnimation('prev');
        }
    });
    
    document.getElementById('nextFlashcard').addEventListener('click', () => {
        if (currentFlashcardIndex < flashcardNotes.length - 1) {
            currentFlashcardIndex++;
            // Reset flip state when changing cards
            isFlipped = false;
            if (flipCardContainer) {
                flipCardContainer.style.transform = 'rotateY(0deg)';
            }
            renderFlashcardWithAnimation('next');
        }
    });
    
    // Edit mode toggle
    let isEditMode = false;
    document.getElementById('editModeToggle').addEventListener('click', () => {
        isEditMode = !isEditMode;
        const editBtn = document.getElementById('editModeToggle');
        if (isEditMode) {
            editBtn.style.background = 'rgba(76, 175, 80, 0.3)';
            const img = editBtn.querySelector('img');
            if (img) {
                img.style.filter = 'brightness(1.3) hue-rotate(90deg)';
            }
            editBtn.title = 'Save changes';
            enableEditMode();
            // Disable dragging when in edit mode
            flashcardWindow.style.pointerEvents = 'auto';
            flashcardWindow.setAttribute('data-draggable', 'false');
            // Disable flip cursor when in edit mode
            if (flipCardContainer) {
                flipCardContainer.style.cursor = 'default';
                flipCardContainer.title = 'Flip is disabled in edit mode';
            }
        } else {
            editBtn.style.background = 'transparent';
            const img = editBtn.querySelector('img');
            if (img) {
                img.style.filter = 'none';
            }
            editBtn.title = 'Edit mode';
            disableEditMode();
            // Re-enable dragging when exiting edit mode
            flashcardWindow.setAttribute('data-draggable', 'true');
            // Re-enable flip cursor when exiting edit mode
            if (flipCardContainer) {
                flipCardContainer.style.cursor = 'pointer';
                flipCardContainer.title = 'Click to flip card';
            }
        }
    });
    
    document.getElementById('closeFlashcard').addEventListener('click', () => {
        // Use complete cleanup instead of just hiding to prevent UI conflicts
        cleanupFlashcardElements();
    });
    
    // Initialize animation settings
    let currentAnimation = localStorage.getItem('flashcardAnimation') || 'flip';
    
    // Update button text to show current animation selection
    document.getElementById('animationDropdownBtn').innerHTML = `🎭 ${currentAnimation.charAt(0).toUpperCase() + currentAnimation.slice(1)} ▼`;
    
    // Column display dropdown handlers
    function populateColumnDisplayDropdown() {
        const dropdown = document.getElementById('columnDisplayDropdown');
        const columns = loadColumnConfig();
        const currentColumn = localStorage.getItem('flashcardDisplayColumn') || 'vocabulary';
        
        dropdown.innerHTML = '';
        
        columns.forEach(column => {
            if (column.id === 'audio') return; // Skip audio column
            
            const option = document.createElement('div');
            option.className = 'column-display-option';
            option.dataset.columnId = column.id;
            option.style.cssText = `
                padding: 8px 12px;
                cursor: pointer;
                font-size: 12px;
                color: ${currentColumn === column.id ? '#4CAF50' : '#ccc'};
                transition: background 0.2s ease;
                ${currentColumn === column.id ? 'background: rgba(76, 175, 80, 0.2);' : ''}
            `;
            option.textContent = column.name;
            
            option.addEventListener('click', (e) => {
                e.stopPropagation();
                localStorage.setItem('flashcardDisplayColumn', column.id);
                
                // Update button text and dropdown display
                const btn = document.getElementById('columnDisplayBtn');
                btn.innerHTML = `📋 ${column.name} ▼`;
                dropdown.style.display = 'none';
                
                // Re-render flashcard to show new column
                renderFlashcard();
                
                // Apply font settings to the new column content
                updateFlashcardText();
                
                // Update dropdown visual states
                dropdown.querySelectorAll('.column-display-option').forEach(opt => {
                    opt.style.color = opt.dataset.columnId === column.id ? '#4CAF50' : '#ccc';
                    opt.style.background = opt.dataset.columnId === column.id ? 'rgba(76, 175, 80, 0.2)' : '';
                });
            });
            
            option.addEventListener('mouseenter', function() {
                if (this.dataset.columnId !== currentColumn) {
                    this.style.background = 'rgba(255, 255, 255, 0.1)';
                }
            });
            
            option.addEventListener('mouseleave', function() {
                if (this.dataset.columnId !== currentColumn) {
                    this.style.background = '';
                }
            });
            
            dropdown.appendChild(option);
        });
    }
    
    // Set initial column display button text
    const currentColumn = localStorage.getItem('flashcardDisplayColumn') || 'vocabulary';
    const columns = loadColumnConfig();
    const selectedColumn = columns.find(col => col.id === currentColumn);
    if (selectedColumn) {
        document.getElementById('columnDisplayBtn').innerHTML = `📋 ${selectedColumn.name} ▼`;
    }
    
    // Populate and set up column display dropdown
    populateColumnDisplayDropdown();
    
    document.getElementById('columnDisplayBtn').addEventListener('click', (e) => {
        e.stopPropagation();
        const dropdown = document.getElementById('columnDisplayDropdown');
        const animationDropdown = document.getElementById('animationDropdown');
        const fontDropdown = document.getElementById('fontSettingsDropdown');
        
        // Close other dropdowns if open
        animationDropdown.style.display = 'none';
        fontDropdown.style.display = 'none';
        
        dropdown.style.display = dropdown.style.display === 'none' ? 'block' : 'none';
    });

    // Font settings dropdown handlers
    document.getElementById('fontSettingsBtn').addEventListener('click', (e) => {
        e.stopPropagation();
        const dropdown = document.getElementById('fontSettingsDropdown');
        const columnDropdown = document.getElementById('columnDisplayDropdown');
        const animationDropdown = document.getElementById('animationDropdown');
        
        // Close other dropdowns if open
        columnDropdown.style.display = 'none';
        animationDropdown.style.display = 'none';
        
        dropdown.style.display = dropdown.style.display === 'none' ? 'block' : 'none';
    });

    // Animation dropdown handlers
    document.getElementById('animationDropdownBtn').addEventListener('click', (e) => {
        e.stopPropagation();
        const dropdown = document.getElementById('animationDropdown');
        const columnDropdown = document.getElementById('columnDisplayDropdown');
        const fontDropdown = document.getElementById('fontSettingsDropdown');
        
        // Close other dropdowns if open
        columnDropdown.style.display = 'none';
        fontDropdown.style.display = 'none';
        
        dropdown.style.display = dropdown.style.display === 'none' ? 'block' : 'none';
    });
    
    // Animation option handlers
    flashcardWindow.querySelectorAll('.animation-option').forEach(option => {
        option.addEventListener('click', (e) => {
            e.stopPropagation();
            currentAnimation = option.dataset.animation;
            localStorage.setItem('flashcardAnimation', currentAnimation);
            document.getElementById('animationDropdown').style.display = 'none';
            
            // Update button text
            document.getElementById('animationDropdownBtn').innerHTML = `🎭 ${currentAnimation.charAt(0).toUpperCase() + currentAnimation.slice(1)} ▼`;
        });
        
        // Hover effects
        option.addEventListener('mouseenter', () => {
            option.style.background = 'rgba(255, 255, 255, 0.1)';
        });
        option.addEventListener('mouseleave', () => {
            option.style.background = 'transparent';
        });
    });
    
    // Font settings event handlers
    const fontFamily = document.getElementById('fontFamily');
    const fontSize = document.getElementById('fontSize');
    const fontSizeValue = document.getElementById('fontSizeValue');
    const textShadow = document.getElementById('textShadow');
    const shadowValue = document.getElementById('shadowValue');
    const fontWeight = document.getElementById('fontWeight');
    const colorOptions = flashcardWindow.querySelectorAll('.color-option');
    
    // Load saved font settings
    const savedFontSettings = loadFontSettings();
    fontFamily.value = savedFontSettings.fontFamily;
    fontSize.value = savedFontSettings.fontSize;
    fontSizeValue.textContent = savedFontSettings.fontSize + 'px';
    textShadow.value = savedFontSettings.textShadow;
    shadowValue.textContent = savedFontSettings.textShadow + 'px';
    fontWeight.value = savedFontSettings.fontWeight;
    
    // Set selected color
    colorOptions.forEach(option => {
        if (option.dataset.color === savedFontSettings.color) {
            option.style.border = '2px solid white';
        } else {
            option.style.border = '2px solid transparent';
        }
    });
    
    // Font family change
    fontFamily.addEventListener('change', () => {
        saveFontSettings();
        updateFlashcardText();
    });
    
    // Font size change
    fontSize.addEventListener('input', () => {
        fontSizeValue.textContent = fontSize.value + 'px';
        saveFontSettings();
        updateFlashcardText();
    });
    
    // Text shadow change
    textShadow.addEventListener('input', () => {
        shadowValue.textContent = textShadow.value + 'px';
        saveFontSettings();
        updateFlashcardText();
    });
    
    // Font weight change
    fontWeight.addEventListener('change', () => {
        saveFontSettings();
        updateFlashcardText();
    });
    
    // Color options
    colorOptions.forEach(option => {
        option.addEventListener('click', () => {
            // Remove selection from all options
            colorOptions.forEach(opt => opt.style.border = '2px solid transparent');
            // Select clicked option
            option.style.border = '2px solid white';
            saveFontSettings();
            updateFlashcardText();
        });
    });

    // Close dropdowns when clicking outside
    document.addEventListener('click', (e) => {
        const animationDropdown = document.getElementById('animationDropdown');
        const columnDisplayDropdown = document.getElementById('columnDisplayDropdown');
        const fontSettingsDropdown = document.getElementById('fontSettingsDropdown');
        
        // Check if click is outside all dropdown buttons and dropdowns
        const isAnimationClick = e.target.closest('#animationDropdownBtn') || e.target.closest('#animationDropdown');
        const isColumnClick = e.target.closest('#columnDisplayBtn') || e.target.closest('#columnDisplayDropdown');
        const isFontClick = e.target.closest('#fontSettingsBtn') || e.target.closest('#fontSettingsDropdown');
        
        // Close dropdowns only if click is outside their respective areas
        if (!isAnimationClick && animationDropdown) {
            animationDropdown.style.display = 'none';
        }
        if (!isColumnClick && columnDisplayDropdown) {
            columnDisplayDropdown.style.display = 'none';
        }
        if (!isFontClick && fontSettingsDropdown) {
            fontSettingsDropdown.style.display = 'none';
        }
    });

    // Prevent dropdowns from closing when clicking inside them
    document.getElementById('fontSettingsDropdown').addEventListener('click', (e) => {
        e.stopPropagation();
    });
    
    document.getElementById('animationDropdown').addEventListener('click', (e) => {
        e.stopPropagation();
    });
    
    document.getElementById('columnDisplayDropdown').addEventListener('click', (e) => {
        e.stopPropagation();
    });

    // Use event delegation to handle button clicks
    flashcardWindow.addEventListener('click', (e) => {
        if (e.target.id === 'flashcardListBtn') {
            e.preventDefault();
            e.stopPropagation();
            showFlashcardList();
        }
    });
    
    // Add resize functionality with position persistence
    const resizeHandle = document.getElementById('flashcardResizeHandle');
    const contentDiv = document.getElementById('flashcardContent');
    const videoDiv = document.getElementById('flashcardVideo');
    
    let isResizing = false;
    let startX, startWidth;
    
    // Load saved resize position
    function loadFlashcardResizePosition() {
        try {
            const savedPosition = localStorage.getItem('flashcardResizePosition');
            if (savedPosition) {
                const position = JSON.parse(savedPosition);
                contentDiv.style.flex = `0 0 ${position.percentage}%`;
                console.log('Loaded flashcard resize position:', position.percentage + '%');
            }
        } catch (e) {
            console.log('Failed to load flashcard resize position:', e);
        }
    }
    
    // Save resize position
    function saveFlashcardResizePosition(percentage) {
        try {
            const position = { percentage: percentage };
            localStorage.setItem('flashcardResizePosition', JSON.stringify(position));
            console.log('Saved flashcard resize position:', percentage + '%');
        } catch (e) {
            console.log('Failed to save flashcard resize position:', e);
        }
    }
    
    // Load the saved position on flashcard creation
    loadFlashcardResizePosition();
    
    resizeHandle.addEventListener('mousedown', (e) => {
        isResizing = true;
        startX = e.clientX;
        startWidth = contentDiv.offsetWidth;
        
        // Visual feedback
        resizeHandle.style.background = '#9c27b0';
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
        
        document.addEventListener('mousemove', handleResize);
        document.addEventListener('mouseup', stopResize);
    });
    
    function handleResize(e) {
        if (!isResizing) return;
        
        const deltaX = e.clientX - startX;
        const newWidth = startWidth + deltaX;
        const containerWidth = flashcardWindow.offsetWidth - 4; // Account for handle width
        
        // Constraints: 30% to 80% of container width
        const minWidth = containerWidth * 0.3;
        const maxWidth = containerWidth * 0.8;
        
        if (newWidth >= minWidth && newWidth <= maxWidth) {
            const percentage = (newWidth / containerWidth) * 100;
            contentDiv.style.flex = `0 0 ${percentage}%`;
            
            // Save the new position
            saveFlashcardResizePosition(percentage);
        }
    }
    
    function stopResize() {
        isResizing = false;
        resizeHandle.style.background = '#555';
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        
        document.removeEventListener('mousemove', handleResize);
        document.removeEventListener('mouseup', stopResize);
    }
    
    // Hover effect for resize handle
    resizeHandle.addEventListener('mouseenter', () => {
        if (!isResizing) {
            resizeHandle.style.background = '#777';
        }
    });
    
    resizeHandle.addEventListener('mouseleave', () => {
        if (!isResizing) {
            resizeHandle.style.background = '#555';
        }
    });
    
    // Add keyboard navigation
    const handleKeyPress = (e) => {
        if (flashcardWindow.style.display === 'block') {
            // Don't interfere with text input in input fields, textareas, or contenteditable elements
            const activeElement = document.activeElement;
            const isInputField = activeElement && (
                activeElement.tagName === 'INPUT' ||
                activeElement.tagName === 'TEXTAREA' ||
                activeElement.contentEditable === 'true' ||
                activeElement.isContentEditable === true ||
                e.target.tagName === 'INPUT' ||
                e.target.tagName === 'TEXTAREA' ||
                e.target.contentEditable === 'true' ||
                e.target.isContentEditable === true
            );
            
            // Skip handling if user is typing in an input field
            if (isInputField) {
                return;
            }
            
            switch(e.key) {
                case 'ArrowLeft':
                    if (currentFlashcardIndex > 0) {
                        currentFlashcardIndex--;
                        renderFlashcard();
                    }
                    e.preventDefault();
                    break;
                case 'ArrowRight':
                    if (currentFlashcardIndex < flashcardNotes.length - 1) {
                        currentFlashcardIndex++;
                        renderFlashcard();
                    }
                    e.preventDefault();
                    break;
                case ',':
                    // Block comma key navigation to prevent interference with text input
                    e.preventDefault();
                    e.stopPropagation();
                    break;
                case '.':
                    // Block period key navigation to prevent interference with text input
                    e.preventDefault();
                    e.stopPropagation();
                    break;
                case ' ':
                    // Only handle spacebar if not immediately after comma
                    const selection = window.getSelection();
                    const isAfterComma = selection.focusNode && 
                                       selection.focusNode.textContent && 
                                       selection.focusOffset > 0 && 
                                       selection.focusNode.textContent[selection.focusOffset - 1] === ',';
                    
                    if (!isAfterComma) {
                        const currentNote = flashcardNotes[currentFlashcardIndex];
                        if (currentNote && currentNote.audio) {
                            try {
                                const audioData = typeof currentNote.audio === 'string' ? JSON.parse(currentNote.audio) : currentNote.audio;
                                playAudioFromData(audioData);
                            } catch (e) {
                                console.error('Error playing audio:', e);
                            }
                        }
                        e.preventDefault();
                    }
                    break;
                case 'Escape':
                    flashcardWindow.style.display = 'none';
                    e.preventDefault();
                    break;
            }
        }
    };
    
    document.addEventListener('keydown', handleKeyPress);
    
    // Set initial draggable state
    flashcardWindow.setAttribute('data-draggable', 'true');
    
    // Add drag functionality using the window itself
    makeDraggableFlashcard(flashcardWindow);
    
    return flashcardWindow;
}

function showFlashcardList() {
    console.log('showFlashcardList called');
    console.log('flashcardNotes:', flashcardNotes);
    
    // Remove existing list window if it exists
    const existingList = document.getElementById('flashcardListWindow');
    if (existingList) {
        document.body.removeChild(existingList);
        return;
    }
    
    // Create compact list window
    const listWindow = document.createElement('div');
    listWindow.id = 'flashcardListWindow';
    listWindow.style.cssText = `
        position: fixed;
        top: 20%;
        left: 50%;
        transform: translateX(-50%);
        width: 400px;
        max-height: 500px;
        background: rgba(0, 0, 0, 0.95);
        border: 2px solid #2196f3;
        border-radius: 8px;
        padding: 0;
        z-index: 1000000001;
        color: white;
        font-family: Arial, sans-serif;
        overflow: hidden;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.5);
    `;
    
    // Get column configuration 
    const allColumns = loadColumnConfig();
    const availableColumns = allColumns.filter(col => col.id !== 'audio');
    
    // Get saved display columns or use first 3 as default
    let displayColumns = JSON.parse(localStorage.getItem('flashcardDisplayColumns') || 'null');
    if (!displayColumns || displayColumns.length === 0) {
        displayColumns = availableColumns.slice(0, 3).map(col => col.id);
    }
    
    // Ensure we have valid columns
    displayColumns = displayColumns.filter(colId => availableColumns.find(col => col.id === colId));
    if (displayColumns.length === 0) {
        displayColumns = availableColumns.slice(0, 3).map(col => col.id);
    }
    
    const selectedColumns = displayColumns.map(colId => availableColumns.find(col => col.id === colId)).filter(Boolean);
    
    // Create header
    const header = document.createElement('div');
    header.style.cssText = `
        background: #333;
        padding: 10px 15px;
        border-bottom: 1px solid #444;
        display: flex;
        justify-content: space-between;
        align-items: center;
    `;
    
    header.innerHTML = `
        <div style="display: flex; align-items: center; gap: 10px;">
            <span style="font-size: 14px; font-weight: bold; color: #2196f3;">📋 Flashcards (${flashcardNotes.length})</span>
            <div style="
                font-size: 10px; 
                color: #888; 
                padding: 2px 6px; 
                background: rgba(76, 175, 80, 0.2); 
                border-radius: 3px; 
                border-left: 2px solid #4caf50;
                cursor: help;
            " title="Hàng có màu xanh: Audio từ video hiện tại">🎵 Video hiện tại</div>
        </div>
        <button id="closeFlashcardList" style="
            background: #d32f2f;
            color: white;
            border: none;
            width: 20px;
            height: 20px;
            border-radius: 50%;
            cursor: pointer;
            font-size: 12px;
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: bold;
        ">✕</button>
    `;
    
    // Create table container
    const tableContainer = document.createElement('div');
    tableContainer.style.cssText = `
        max-height: 400px;
        overflow-y: auto;
        padding: 10px;
    `;
    
    // Create table
    const table = document.createElement('table');
    table.style.cssText = `
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
    `;
    
    // Create table header
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    headerRow.style.cssText = `
        background: #222;
        position: sticky;
        top: 0;
        z-index: 1;
    `;
    
    // Create number column header
    const numberHeader = document.createElement('th');
    numberHeader.style.cssText = 'padding: 8px 4px; border: 1px solid #555; text-align: left; font-size: 10px; color: #bbb; width: 30px;';
    numberHeader.textContent = '#';
    headerRow.appendChild(numberHeader);
    
    // Create dropdown headers for each column
    selectedColumns.forEach((col, index) => {
        const th = document.createElement('th');
        th.style.cssText = 'padding: 4px; border: 1px solid #555; text-align: left; font-size: 10px; color: #bbb; max-width: 120px; position: relative;';
        
        th.innerHTML = `
            <div style="display: flex; align-items: center; justify-content: space-between; cursor: pointer;" class="column-header" data-column-index="${index}">
                <span style="flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${col.name}</span>
                <span style="margin-left: 4px; font-size: 8px; color: #888;">▼</span>
            </div>
            <div class="column-dropdown" data-column-index="${index}" style="
                display: none;
                position: absolute;
                top: 100%;
                left: 0;
                right: 0;
                background: #222;
                border: 1px solid #555;
                border-radius: 4px;
                z-index: 1000;
                max-height: 200px;
                overflow-y: auto;
                box-shadow: 0 4px 8px rgba(0,0,0,0.3);
            ">
                ${availableColumns.map(availCol => `
                    <div class="dropdown-item" data-column-id="${availCol.id}" data-target-index="${index}" style="
                        padding: 6px 8px;
                        cursor: pointer;
                        border-bottom: 1px solid #333;
                        font-size: 11px;
                        color: ${availCol.id === col.id ? '#2196f3' : '#ccc'};
                        background: ${availCol.id === col.id ? '#333' : 'transparent'};
                    ">
                        ${availCol.name}
                    </div>
                `).join('')}
            </div>
        `;
        
        headerRow.appendChild(th);
    });
    
    thead.appendChild(headerRow);
    table.appendChild(thead);
    
    // Create table body
    const tbody = document.createElement('tbody');
    
    flashcardNotes.forEach((note, index) => {
        const row = document.createElement('tr');
        
        // Check if this note has audio from current video
        let hasCurrentVideoAudio = false;
        if (note.audio) {
            try {
                const audioData = typeof note.audio === 'string' ? JSON.parse(note.audio) : note.audio;
                hasCurrentVideoAudio = isSameVideoAsAudio(audioData);
            } catch (e) {
                hasCurrentVideoAudio = false;
            }
        }
        
        let backgroundColor = 'transparent';
        let borderColor = '';
        
        if (index === currentFlashcardIndex) {
            backgroundColor = '#333';
            borderColor = 'border-left: 3px solid #2196f3;';
        } else if (hasCurrentVideoAudio) {
            backgroundColor = 'rgba(76, 175, 80, 0.2)'; // Light green for current video audio
            borderColor = 'border-left: 3px solid #4caf50;';
        }
        
        row.style.cssText = `
            cursor: pointer;
            transition: background-color 0.2s ease;
            background: ${backgroundColor};
            ${borderColor}
        `;
        
        // Add hover effects  
        row.addEventListener('mouseenter', () => {
            if (index !== currentFlashcardIndex) {
                if (hasCurrentVideoAudio) {
                    row.style.background = 'rgba(76, 175, 80, 0.35)'; // Darker green on hover
                } else {
                    row.style.background = '#222';
                }
            }
        });
        
        row.addEventListener('mouseleave', () => {
            if (index !== currentFlashcardIndex) {
                if (hasCurrentVideoAudio) {
                    row.style.background = 'rgba(76, 175, 80, 0.2)'; // Return to light green
                } else {
                    row.style.background = 'transparent';
                }
            }
        });
        
        // Add click handler
        row.addEventListener('click', () => {
            currentFlashcardIndex = index;
            renderFlashcard();
            document.body.removeChild(listWindow);
        });
        
        // Create cells
        const indexCell = document.createElement('td');
        indexCell.style.cssText = `
            padding: 6px 4px;
            border: 1px solid #555;
            text-align: center;
            font-size: 10px;
            color: #888;
            font-weight: bold;
        `;
        indexCell.textContent = index + 1;
        row.appendChild(indexCell);
        
        selectedColumns.forEach(column => {
            const cell = document.createElement('td');
            cell.style.cssText = `
                padding: 6px 4px;
                border: 1px solid #555;
                font-size: 11px;
                max-width: 120px;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            `;
            
            const value = note[column.id] || '';
            const truncated = value.length > 30 ? value.substring(0, 30) + '...' : value;
            cell.textContent = truncated;
            cell.title = value; // Show full text on hover
            row.appendChild(cell);
        });
        
        tbody.appendChild(row);
    });
    
    table.appendChild(tbody);
    tableContainer.appendChild(table);
    
    // Assemble the window
    listWindow.appendChild(header);
    listWindow.appendChild(tableContainer);
    
    // Add dropdown functionality
    listWindow.querySelectorAll('.column-header').forEach(header => {
        header.addEventListener('click', (e) => {
            e.stopPropagation();
            const index = header.dataset.columnIndex;
            const dropdown = listWindow.querySelector(`[data-column-index="${index}"].column-dropdown`);
            
            // Close all other dropdowns
            listWindow.querySelectorAll('.column-dropdown').forEach(dd => {
                if (dd !== dropdown) dd.style.display = 'none';
            });
            
            // Toggle current dropdown
            dropdown.style.display = dropdown.style.display === 'none' ? 'block' : 'none';
        });
    });
    
    // Add dropdown item click handlers
    listWindow.querySelectorAll('.dropdown-item').forEach(item => {
        item.addEventListener('click', (e) => {
            e.stopPropagation();
            const targetIndex = parseInt(item.dataset.targetIndex);
            const newColumnId = item.dataset.columnId;
            
            // Update the display columns
            displayColumns[targetIndex] = newColumnId;
            localStorage.setItem('flashcardDisplayColumns', JSON.stringify(displayColumns));
            
            // Close dropdown and refresh list
            listWindow.querySelectorAll('.column-dropdown').forEach(dd => dd.style.display = 'none');
            document.body.removeChild(listWindow);
            showFlashcardList(); // Refresh the list
        });
        
        // Add hover effects
        item.addEventListener('mouseenter', () => {
            item.style.background = '#444';
        });
        item.addEventListener('mouseleave', () => {
            const isSelected = item.style.color === 'rgb(33, 150, 243)'; // #2196f3
            item.style.background = isSelected ? '#333' : 'transparent';
        });
    });
    
    // Close dropdowns when clicking outside
    document.addEventListener('click', (e) => {
        if (!listWindow.contains(e.target)) {
            listWindow.querySelectorAll('.column-dropdown').forEach(dd => dd.style.display = 'none');
        }
    });
    
    // Add close handler
    header.querySelector('#closeFlashcardList').addEventListener('click', () => {
        document.body.removeChild(listWindow);
    });
    
    // Close on ESC key
    const handleEsc = (e) => {
        if (e.key === 'Escape') {
            if (document.getElementById('flashcardListWindow')) {
                document.body.removeChild(listWindow);
            }
            document.removeEventListener('keydown', handleEsc);
        }
    };
    document.addEventListener('keydown', handleEsc);
    
    document.body.appendChild(listWindow);
    
    // Auto-scroll to current flashcard
    setTimeout(() => {
        const currentRow = tbody.children[currentFlashcardIndex];
        if (currentRow) {
            currentRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, 100);
}

function makeDraggableFlashcard(flashcardWindow) {
    let isDragging = false;
    let startX, startY, initialX, initialY;
    
    // Make the entire window draggable, but exclude interactive elements
    flashcardWindow.addEventListener('mousedown', (e) => {
        // Don't drag if window is not draggable (in edit mode)
        if (flashcardWindow.getAttribute('data-draggable') === 'false') {
            return;
        }
        
        // Don't drag if clicking on buttons, inputs, or resize handle
        if (e.target.tagName === 'BUTTON' || 
            e.target.tagName === 'INPUT' || 
            e.target.tagName === 'CANVAS' ||
            e.target.tagName === 'TEXTAREA' ||
            e.target.contentEditable === 'true' ||
            e.target.id === 'flashcardResizeHandle' ||
            e.target.closest('#flashcardResizeHandle') ||
            e.target.closest('[data-no-drag]')) {
            return;
        }
        
        // Don't drag if clicking in the resize area (bottom-right corner)
        const rect = flashcardWindow.getBoundingClientRect();
        const resizeAreaSize = 20; // Size of the resize area
        const isInResizeArea = (
            e.clientX > rect.right - resizeAreaSize &&
            e.clientY > rect.bottom - resizeAreaSize
        );
        
        if (isInResizeArea) {
            return;
        }
        
        isDragging = true;
        startX = e.clientX;
        startY = e.clientY;
        
        initialX = rect.left;
        initialY = rect.top;
        
        // Visual feedback
        flashcardWindow.style.opacity = '0.9';
        document.body.style.cursor = 'move';
        
        document.addEventListener('mousemove', drag);
        document.addEventListener('mouseup', stopDrag);
    });
    
    function drag(e) {
        if (!isDragging) return;
        
        const deltaX = e.clientX - startX;
        const deltaY = e.clientY - startY;
        
        flashcardWindow.style.left = (initialX + deltaX) + 'px';
        flashcardWindow.style.top = (initialY + deltaY) + 'px';
        flashcardWindow.style.transform = 'none';
    }
    
    function stopDrag() {
        isDragging = false;
        flashcardWindow.style.opacity = '1';
        document.body.style.cursor = '';
        document.removeEventListener('mousemove', drag);
        document.removeEventListener('mouseup', stopDrag);
    }
}

// Apply theme to flashcard window


// Enhanced animation function with multiple animation types
function renderFlashcardWithAnimation(direction = 'none') {
    const contentArea = document.getElementById('flashcardContent');
    if (!contentArea) {
        renderFlashcard();
        return;
    }
    
    const currentAnimation = localStorage.getItem('flashcardAnimation') || 'flip';
    
    if (currentAnimation === 'none') {
        renderFlashcard();
        return;
    }
    
    // Clear any existing animation classes
    contentArea.classList.remove('flipping-out', 'fading-out', 'sliding-out', 'zooming-out');
    
    switch(currentAnimation) {
        case 'flip':
            contentArea.classList.add('flipping-out');
            break;
        case 'fade':
            contentArea.classList.add('fading-out');
            break;
        case 'slide':
            contentArea.classList.add('sliding-out');
            break;
        case 'zoom':
            contentArea.classList.add('zooming-out');
            break;
        default:
            contentArea.classList.add('flipping-out');
    }
    
    // Wait for animation to complete, then update content
    setTimeout(() => {
        renderFlashcard();
        contentArea.classList.remove('flipping-out', 'fading-out', 'sliding-out', 'zooming-out');
    }, 300);
}

function renderFlashcard() {
    // Clean up previous video handlers and optimize performance
    if (window.flashcardVideoCleanup) {
        window.flashcardVideoCleanup();
        window.flashcardVideoCleanup = null;
    }
    
    // Debounce flashcard rendering to prevent rapid successive calls
    if (window.flashcardRenderDebounce) {
        clearTimeout(window.flashcardRenderDebounce);
    }
    
    // Use requestAnimationFrame for smoother rendering
    window.flashcardRenderDebounce = requestAnimationFrame(() => {
        renderFlashcardContent();
        updateProgressIndicator();
        // Apply font settings after rendering content
        setTimeout(() => {
            updateFlashcardText();
        }, 50);
        window.flashcardRenderDebounce = null;
    });
}

// Update progress indicator
function updateProgressIndicator() {
    const counter = document.getElementById('flashcardCounter');
    const progressBar = document.getElementById('flashcardProgressBar');
    
    if (counter && progressBar) {
        counter.textContent = `${currentFlashcardIndex + 1} / ${flashcardNotes.length}`;
        const progress = ((currentFlashcardIndex + 1) / flashcardNotes.length) * 100;
        progressBar.style.width = progress + '%';
    }
}

// Font formatting functions
// Debounced save for flashcard edit mode
const debouncedFlashcardSave = (function() {
    let saveTimeout;
    return function() {
        clearTimeout(saveTimeout);
        saveTimeout = setTimeout(() => {
            saveFlashcardChanges();
        }, 500); // Save after 500ms of no typing
    };
})();

function enableEditMode() {
    const fields = document.querySelectorAll('.field-content');
    fields.forEach(field => {
        field.contentEditable = 'true';
        field.style.border = '2px dashed rgba(76, 175, 80, 0.5)';
        field.style.borderRadius = '4px';
        field.style.cursor = 'text';
        field.addEventListener('focus', showFontToolbar);
        field.addEventListener('blur', hideFontToolbar);
        field.addEventListener('input', debouncedFlashcardSave);
    });
    console.log('Edit mode enabled for', fields.length, 'fields');
}

function disableEditMode() {
    const fields = document.querySelectorAll('.field-content');
    fields.forEach(field => {
        field.contentEditable = 'false';
        field.style.border = 'none';
        field.style.cursor = 'default';
        field.removeEventListener('focus', showFontToolbar);
        field.removeEventListener('blur', hideFontToolbar);
        field.removeEventListener('input', debouncedFlashcardSave);
    });
    // Force save changes when exiting edit mode
    saveFlashcardChanges();
    console.log('Edit mode disabled and changes saved');
}

function showFontToolbar(event) {
    hideFontToolbar(); // Hide any existing toolbar
    
    const field = event.target;
    const toolbar = createFontToolbar();
    field.parentElement.appendChild(toolbar);
    
    // Position toolbar
    setTimeout(() => {
        toolbar.classList.add('active');
    }, 10);
}

function hideFontToolbar() {
    const existingToolbar = document.querySelector('.font-toolbar.active');
    if (existingToolbar) {
        existingToolbar.remove();
    }
}

function createFontToolbar() {
    const toolbar = document.createElement('div');
    toolbar.className = 'font-toolbar';
    
    // Create buttons with direct event listeners instead of onclick
    const boldBtn = document.createElement('button');
    boldBtn.className = 'font-btn';
    boldBtn.title = 'Bold';
    boldBtn.innerHTML = '<b>B</b>';
    boldBtn.addEventListener('click', () => formatText('bold'));
    
    const italicBtn = document.createElement('button');
    italicBtn.className = 'font-btn';
    italicBtn.title = 'Italic';
    italicBtn.innerHTML = '<i>I</i>';
    italicBtn.addEventListener('click', () => formatText('italic'));
    
    const underlineBtn = document.createElement('button');
    underlineBtn.className = 'font-btn';
    underlineBtn.title = 'Underline';
    underlineBtn.innerHTML = '<u>U</u>';
    underlineBtn.addEventListener('click', () => formatText('underline'));
    
    const fontSizeInput = document.createElement('input');
    fontSizeInput.type = 'number';
    fontSizeInput.className = 'font-size-input';
    fontSizeInput.min = '8';
    fontSizeInput.max = '32';
    fontSizeInput.value = '16';
    fontSizeInput.title = 'Font Size';
    fontSizeInput.addEventListener('change', (e) => changeFontSize(e.target.value));
    
    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.className = 'color-input';
    colorInput.value = '#ffffff';
    colorInput.title = 'Text Color';
    colorInput.addEventListener('change', (e) => changeTextColor(e.target.value));
    
    const clearBtn = document.createElement('button');
    clearBtn.className = 'font-btn';
    clearBtn.title = 'Clear Format';
    clearBtn.innerHTML = '✖';
    clearBtn.addEventListener('click', () => formatText('removeFormat'));
    
    toolbar.appendChild(boldBtn);
    toolbar.appendChild(italicBtn);
    toolbar.appendChild(underlineBtn);
    toolbar.appendChild(fontSizeInput);
    toolbar.appendChild(colorInput);
    toolbar.appendChild(clearBtn);
    
    return toolbar;
}

function formatText(command) {
    document.execCommand(command, false, null);
    updateFormatButtons();
}

function changeFontSize(size) {
    document.execCommand('fontSize', false, '7');
    const fontElements = document.querySelectorAll('font[size="7"]');
    fontElements.forEach(element => {
        element.removeAttribute('size');
        element.style.fontSize = size + 'px';
    });
}

function changeTextColor(color) {
    document.execCommand('foreColor', false, color);
}

function updateFormatButtons() {
    const toolbar = document.querySelector('.font-toolbar.active');
    if (!toolbar) return;
    
    const buttons = toolbar.querySelectorAll('.font-btn');
    const boldBtn = buttons[0]; // B button
    const italicBtn = buttons[1]; // I button
    const underlineBtn = buttons[2]; // U button
    
    if (boldBtn) boldBtn.classList.toggle('active', document.queryCommandState('bold'));
    if (italicBtn) italicBtn.classList.toggle('active', document.queryCommandState('italic'));
    if (underlineBtn) underlineBtn.classList.toggle('active', document.queryCommandState('underline'));
}

async function saveFlashcardChanges() {
    const currentNote = flashcardNotes[currentFlashcardIndex];
    const fields = document.querySelectorAll('.field-content');
    
    console.log('Saving flashcard changes for', fields.length, 'fields');
    
    fields.forEach((field, index) => {
        const columnId = field.dataset.columnId;
        if (columnId && currentNote) {
            const oldValue = currentNote[columnId];
            const newValue = field.innerHTML;
            currentNote[columnId] = newValue;
            console.log('Updated field', columnId, 'from:', oldValue, 'to:', newValue);
        }
    });
    
    // Save to IndexedDB
    const allNotes = await loadVocabularyNotes();
    const noteIndex = allNotes.findIndex(note => String(note.id) === String(currentNote.id));
    if (noteIndex !== -1) {
        allNotes[noteIndex] = currentNote;
        await saveVocabularyNotes(allNotes);
        console.log('Saved changes to IndexedDB for note ID:', currentNote.id);
    } else {
        console.log('Could not find note to save:', currentNote.id);
    }
}

async function renderFlashcardContent() {
    // Reset loop state when opening flashcard mode
    if (window.resetLoopFromExternal) {
        window.resetLoopFromExternal();
    }
    
    const currentNote = flashcardNotes[currentFlashcardIndex];
    const columns = loadColumnConfig();
    
    // Update text content on back of card with 2-column layout
    const contentDiv = document.getElementById('flashcardContent');
    contentDiv.innerHTML = '';
    
    // Create main container for grid-based layout with centered alignment
    const mainContainer = document.createElement('div');
    mainContainer.style.cssText = `
        display: grid;
        grid-template-columns: 120px 1fr;
        width: 100%;
        height: 100%;
        gap: 15px 20px;
        align-items: center;
    `;
    
    columns.forEach(column => {
        if (column.id === 'audio' || column.id === 'video') return; // Skip audio and video columns in content
        
        const value = currentNote[column.id] || '';
        if (value.trim()) {
            // Create label
            const labelDiv = document.createElement('div');
            labelDiv.style.cssText = `
                font-size: 16px;
                color: white;
                text-transform: uppercase;
                letter-spacing: 1px;
                font-family: Kosugi Maru;
                font-weight: bold;
                text-shadow: 
                    -1px -1px 0 #000,
                     1px -1px 0 #000,
                    -1px  1px 0 #000,
                     1px  1px 0 #000;
                text-align: right;
                padding: 0;
                line-height: 1.6;
                grid-column: 1;
            `;
            labelDiv.textContent = column.name;
            
            // Create content
            const contentSpan = document.createElement('div');
            contentSpan.className = 'field-content';
            contentSpan.style.cssText = `
                font-family: Kosugi Maru;
                color: white;
                font-weight: bold;
                text-shadow: 
                    -1px -1px 0 #000,
                     1px -1px 0 #000,
                    -1px  1px 0 #000,
                     1px  1px 0 #000;
                font-size: 18px;
                line-height: 1.6;
                background: none;
                border: none;
                padding: 0;
                margin: 0;
                text-align: left;
                word-wrap: break-word;
                word-break: break-word;
                overflow-wrap: break-word;
                white-space: pre-wrap;
                hyphens: auto;
                max-width: 100%;
                box-sizing: border-box;
                display: block;
                outline: none;
                cursor: text;
                grid-column: 2;
            `;
            contentSpan.innerHTML = value;
            contentSpan.setAttribute('data-column-id', column.id);
            contentSpan.contentEditable = 'false';
            
            mainContainer.appendChild(labelDiv);
            mainContainer.appendChild(contentSpan);
        }
    });
    
    contentDiv.appendChild(mainContainer);
    
    // Update video section (front of card)
    const videoDiv = document.getElementById('flashcardVideo');
    let audioData = null;
    
    try {
        audioData = currentNote.audio ? (typeof currentNote.audio === 'string' ? JSON.parse(currentNote.audio) : currentNote.audio) : null;
    } catch (e) {
        audioData = null;
    }
    
    const mainVideo = document.querySelector('video');
    
    // NEW PRIORITY SYSTEM: Check for recorded video first (highest priority)
    const videoData = currentNote ? await getVideoData(currentNote.id) : null;
    
    console.log('Flashcard video data check:', {
        noteId: currentNote?.id,
        hasVideoData: !!videoData,
        videoDataStructure: videoData ? Object.keys(videoData) : null,
        blobExists: videoData ? !!videoData.blob : false,
        blobSize: videoData?.blob?.size,
        blobType: videoData?.blob?.type
    });
    
    if (videoData && videoData.blob) {
        // PRIORITY 1: Recorded video - can play regardless of current URL
        const displayColumn = localStorage.getItem('flashcardDisplayColumn') || 'vocabulary';
        const columns = loadColumnConfig();
        const selectedColumn = columns.find(col => col.id === displayColumn);
        const displayContent = currentNote[displayColumn] || '';
        
        videoDiv.innerHTML = `
            <div style="width: 100%; height: 100%; display: flex; flex-direction: column; position: relative;">
                <!-- Column content display area - positioned above -->
                <div style="
                    position: absolute;
                    top: -120px;
                    left: 0;
                    right: 0;
                    text-align: center;
                    z-index: 10;
                ">
                    <div style="
                        font-family: 'Courier New', monospace;
                        color: #4CAF50;
                        font-weight: bold;
                        font-size: 18px;
                        text-shadow: 2px 2px 4px rgba(0,0,0,0.8);
                        text-align: center;
                        word-wrap: break-word;
                        max-width: 100%;
                        padding: 5px;
                    ">${displayContent || '(Trống)'}</div>
                </div>
                
                <div style="flex: 1; background: rgba(0,0,0,0.1); border-radius: 8px; overflow: hidden; position: relative;">
                    <video style="width: 100%; height: 100%; object-fit: contain; background: transparent !important; cursor: pointer;" 
                           controls 
                           preload="metadata"
                           muted
                           playsinline
                           loop
                           autoplay
                           id="flashcardRecordedVideo">
                    </video>
                    <div style="position: absolute; top: 8px; left: 8px; background: rgba(255, 0, 0, 0.8); color: white; padding: 4px 8px; border-radius: 4px; font-size: 12px;">
                        🔴 Recorded Video
                    </div>
                </div>
            </div>
        `;
        
        // Set up recorded video playback with comprehensive error handling
        const recordedVideo = document.getElementById('flashcardRecordedVideo');
        if (recordedVideo) {
            // Handle different video data structures
            let videoBlob = null;
            if (videoData.blob instanceof Blob) {
                videoBlob = videoData.blob;
            } else if (videoData.videoData instanceof Blob) {
                videoBlob = videoData.videoData; // Alternative structure from recordings
            } else if (typeof videoData.blob === 'string') {
                // Handle base64 encoded blob data
                try {
                    const byteCharacters = atob(videoData.blob);
                    const byteNumbers = new Array(byteCharacters.length);
                    for (let i = 0; i < byteCharacters.length; i++) {
                        byteNumbers[i] = byteCharacters.charCodeAt(i);
                    }
                    const byteArray = new Uint8Array(byteNumbers);
                    videoBlob = new Blob([byteArray], { type: 'video/webm' });
                } catch (e) {
                    console.error('Failed to decode base64 video data:', e);
                }
            }
            
            if (videoBlob) {
                console.log('Setting up recorded video:', {
                    blobSize: videoBlob.size,
                    blobType: videoBlob.type,
                    videoDataKeys: Object.keys(videoData)
                });
                
                const videoUrl = URL.createObjectURL(videoBlob);
                recordedVideo.src = videoUrl;
                
                // Set loading timeout
                const loadTimeout = setTimeout(() => {
                    console.warn('Video loading timeout - video may be corrupted');
                    recordedVideo.style.background = 'transparent';
                }, 10000);
                
                // Add event listeners for debugging
                recordedVideo.addEventListener('loadstart', () => {
                    console.log('Video loadstart event');
                });
                
                recordedVideo.addEventListener('loadedmetadata', () => {
                    clearTimeout(loadTimeout);
                    console.log('Video metadata loaded:', {
                        duration: recordedVideo.duration,
                        videoWidth: recordedVideo.videoWidth,
                        videoHeight: recordedVideo.videoHeight
                    });
                });
                
                recordedVideo.addEventListener('canplay', () => {
                    clearTimeout(loadTimeout);
                    console.log('Video can play');
                    recordedVideo.style.background = 'transparent';
                });
                
                recordedVideo.addEventListener('error', (e) => {
                    clearTimeout(loadTimeout);
                    console.error('Video error:', e, recordedVideo.error);
                    // Show error message instead of blank video
                    const errorDiv = document.createElement('div');
                    errorDiv.innerHTML = `
                        <div style="
                            position: absolute;
                            top: 50%;
                            left: 50%;
                            transform: translate(-50%, -50%);
                            color: white;
                            text-align: center;
                            font-size: 14px;
                        ">
                            ❌ Video không thể phát<br>
                            <small>Dữ liệu video có thể bị lỗi</small>
                        </div>
                    `;
                    recordedVideo.parentElement.appendChild(errorDiv);
                });
                
                // Auto-play the video for better user experience (with user gesture fallback)
                recordedVideo.addEventListener('loadeddata', () => {
                    clearTimeout(loadTimeout);
                    // Try to play, but don't force it if browser prevents autoplay
                    recordedVideo.play().catch(e => {
                        console.log('Auto-play prevented (normal behavior):', e.message);
                    });
                });
                
                // Clean up URL when video is removed
                window.flashcardVideoCleanup = () => {
                    clearTimeout(loadTimeout);
                    URL.revokeObjectURL(videoUrl);
                };
            } else {
                console.error('No valid video blob found in video data:', videoData);
                // Show fallback message
                recordedVideo.style.display = 'none';
                const fallbackDiv = document.createElement('div');
                fallbackDiv.innerHTML = `
                    <div style="
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        height: 100%;
                        color: white;
                        text-align: center;
                        font-size: 14px;
                        background: #333;
                        border-radius: 8px;
                    ">
                        ⚠️ Video data invalid<br>
                        <small>Try recording again</small>
                    </div>
                `;
                recordedVideo.parentElement.appendChild(fallbackDiv);
            }
        }
        
        console.log('Flashcard showing recorded video (priority 1)');
        
    } else if (audioData) {
        // PRIORITY 2: Timestamp video (requires same URL)
        const isSameVideo = isSameVideoAsAudio(audioData);
        
        if (mainVideo && isSameVideo) {
            // Auto-sync to timestamp when flashcard has audio
            mainVideo.currentTime = audioData.start;
            mainVideo.play().catch(e => console.log('Auto-sync play failed:', e));
            
            // Show visual feedback for auto-sync
            const syncFeedback = document.createElement('div');
            syncFeedback.style.cssText = `
                position: fixed;
                top: 20px;
                right: 20px;
                background: rgba(76, 175, 80, 0.9);
                color: white;
                padding: 8px 16px;
                border-radius: 6px;
                font-size: 14px;
                z-index: 1000000001;
                box-shadow: 0 2px 8px rgba(0,0,0,0.3);
                animation: fadeInOut 2s ease-in-out;
            `;
            syncFeedback.innerHTML = `🔄 Auto-sync to ${audioData.start.toFixed(1)}s`;
            
            // Add CSS animation
            const style = document.createElement('style');
            style.textContent = `
                @keyframes fadeInOut {
                    0%, 100% { opacity: 0; transform: translateY(-10px); }
                    20%, 80% { opacity: 1; transform: translateY(0); }
                }
            `;
            document.head.appendChild(style);
            
            document.body.appendChild(syncFeedback);
            
            // Remove feedback after animation
            setTimeout(() => {
                if (syncFeedback.parentElement) {
                    syncFeedback.parentElement.removeChild(syncFeedback);
                }
            }, 2000);
            // Create actual mini video element synchronized with main video
            const miniVideoId = 'flashcardMiniVideo';
            const startTime = audioData.start;
            const endTime = audioData.end || (audioData.start + 5);
            
            // Get selected display column content
            const displayColumn = localStorage.getItem('flashcardDisplayColumn') || 'vocabulary';
            const columns = loadColumnConfig();
            const selectedColumn = columns.find(col => col.id === displayColumn);
            const displayContent = currentNote[displayColumn] || '';
            
            videoDiv.innerHTML = `
                <div style="width: 100%; height: 100%; display: flex; flex-direction: column; position: relative;">
                    <!-- Column content display area - positioned above -->
                    <div style="
                        position: absolute;
                        top: -120px;
                        left: 0;
                        right: 0;
                        text-align: center;
                        z-index: 10;
                    ">
                        <div style="
                            font-family: 'Courier New', monospace;
                            color: #4CAF50;
                            font-weight: bold;
                            font-size: 18px;
                            text-shadow: 2px 2px 4px rgba(0,0,0,0.8);
                            text-align: center;
                            word-wrap: break-word;
                            max-width: 100%;
                            padding: 5px;
                        ">${displayContent || '(Trống)'}</div>
                    </div>
                    

                    <div style="flex: 1; background: transparent; border-radius: 8px; overflow: hidden; position: relative;">
                        <canvas id="${miniVideoId}" 
                               style="width: 100%; height: 100%; object-fit: contain; background: transparent; cursor: pointer;"
                               width="640" height="360">
                        </canvas>
                        <div id="miniVideoPlayIcon" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); color: white; font-size: 48px; text-shadow: 2px 2px 4px rgba(0,0,0,0.8); pointer-events: none;">▶️</div>
                        <div style="position: absolute; bottom: 8px; right: 8px; background: rgba(0,0,0,0.8); color: white; padding: 4px 8px; border-radius: 4px; font-size: 12px;">
                            ${startTime.toFixed(1)}s - ${endTime.toFixed(1)}s
                        </div>
                        <div style="position: absolute; top: 8px; left: 8px; background: rgba(76, 175, 80, 0.8); color: white; padding: 4px 8px; border-radius: 4px; font-size: 12px;">
                            🎬 Live Preview
                        </div>
                        <button id="flashcardAudioBtn" style="position: absolute; top: 8px; right: 8px; background: #2196f3; color: white; border: none; padding: 6px 10px; border-radius: 50%; cursor: pointer; font-size: 14px; box-shadow: 0 2px 4px rgba(0,0,0,0.3); z-index: 10;">🔊</button>
                    </div>
                </div>
            `;
            
            // Set up canvas-based video preview
            const canvas = document.getElementById(miniVideoId);
            const ctx = canvas.getContext('2d');
            const playIcon = document.getElementById('miniVideoPlayIcon');
            
            let isPlaying = false;
            let previewInterval;
            
            // Enhanced function to capture and display video frame with better quality
            const captureFrame = () => {
                try {
                    // Enable high-quality rendering
                    ctx.imageSmoothingEnabled = true;
                    ctx.imageSmoothingQuality = 'high';
                    
                    // Clear canvas for better rendering
                    ctx.clearRect(0, 0, canvas.width, canvas.height);
                    
                    // Draw video frame with high quality
                    ctx.drawImage(mainVideo, 0, 0, canvas.width, canvas.height);
                    playIcon.style.display = mainVideo.paused ? 'block' : 'none';
                } catch (e) {
                    // Fallback: draw a placeholder
                    ctx.fillStyle = '#333';
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    ctx.fillStyle = '#fff';
                    ctx.font = '16px Arial';
                    ctx.textAlign = 'center';
                    ctx.fillText('Video', canvas.width/2, canvas.height/2);
                    playIcon.style.display = 'block';
                }
            };
            
            // Start preview updates with higher quality
            const startPreview = () => {
                if (previewInterval) clearInterval(previewInterval);
                previewInterval = setInterval(captureFrame, 50); // Update every 50ms for smoother video
                captureFrame(); // Initial capture
            };
            
            // Stop preview updates
            const stopPreview = () => {
                if (previewInterval) {
                    clearInterval(previewInterval);
                    previewInterval = null;
                }
            };
            
            // Canvas click handler
            canvas.addEventListener('click', () => {
                if (mainVideo.paused) {
                    mainVideo.currentTime = startTime;
                    mainVideo.play().catch(e => console.log('Main video play failed:', e));
                } else {
                    mainVideo.pause();
                }
            });
            
            // Initialize preview
            startPreview();
            
            console.log('Canvas-based video preview initialized');
            console.log('Start time:', startTime, 'End time:', endTime);
            
            // Auto-loop functionality for main video when in timestamp range
            let mainVideoLoopHandler;
            let playHandler;
            let pauseHandler;
            
            const setupMainVideoLoop = () => {
                // Clean up existing handlers
                if (mainVideoLoopHandler) {
                    mainVideo.removeEventListener('timeupdate', mainVideoLoopHandler);
                }
                if (playHandler) {
                    mainVideo.removeEventListener('play', playHandler);
                }
                if (pauseHandler) {
                    mainVideo.removeEventListener('pause', pauseHandler);
                }
                
                // Create new loop handler
                mainVideoLoopHandler = () => {
                    const currentTime = mainVideo.currentTime;
                    // Update canvas preview continuously
                    if (previewInterval) {
                        captureFrame();
                    }
                    
                    // Loop if video is playing and outside the timestamp range
                    if (!mainVideo.paused && (currentTime >= endTime || currentTime < startTime)) {
                        console.log('Loop triggered: currentTime =', currentTime, 'startTime =', startTime, 'endTime =', endTime);
                        mainVideo.currentTime = startTime;
                    }
                };
                
                // Create play/pause handlers for video state tracking
                playHandler = () => {
                    isPlaying = true;
                };
                
                pauseHandler = () => {
                    isPlaying = false;
                };
                
                // Attach all handlers
                mainVideo.addEventListener('timeupdate', mainVideoLoopHandler);
                mainVideo.addEventListener('play', playHandler);
                mainVideo.addEventListener('pause', pauseHandler);
            };
            
            // Initialize main video loop
            setupMainVideoLoop();
            
            // Click on canvas to play/pause video
            canvas.addEventListener('click', () => {
                if (mainVideo.paused) {
                    mainVideo.currentTime = startTime;
                    mainVideo.play().catch(e => console.log('Main video play failed:', e));
                    isPlaying = true;
                } else {
                    mainVideo.pause();
                    isPlaying = false;
                }
            });
            
            // Play/pause handlers are now managed in setupMainVideoLoop function
            
            // Add audio button event listener
            document.getElementById('flashcardAudioBtn').addEventListener('click', () => {
                const currentNote = flashcardNotes[currentFlashcardIndex];
                if (currentNote && currentNote.audio) {
                    try {
                        const audioData = typeof currentNote.audio === 'string' ? JSON.parse(currentNote.audio) : currentNote.audio;
                        playAudioFromData(audioData);
                    } catch (e) {
                        console.error('Error playing audio:', e);
                    }
                }
            });
            
            // Store cleanup function for when flashcard changes
            window.flashcardVideoCleanup = () => {
                if (mainVideoLoopHandler) {
                    mainVideo.removeEventListener('timeupdate', mainVideoLoopHandler);
                    mainVideoLoopHandler = null;
                }
                if (playHandler) {
                    mainVideo.removeEventListener('play', playHandler);
                    playHandler = null;
                }
                if (pauseHandler) {
                    mainVideo.removeEventListener('pause', pauseHandler);
                    pauseHandler = null;
                }
                if (previewInterval) {
                    clearInterval(previewInterval);
                    previewInterval = null;
                }
                stopPreview();
                isPlaying = false;
            };
            
            // For same video source, don't show image overlay - just the video preview
            
        } else {
            // FIXED: For different video, show image in center if available, otherwise show video info
            const currentNote = flashcardNotes[currentFlashcardIndex];
            const imageData = currentNote ? await getImageData(currentNote.id) : null;
            
            if (imageData && imageData.dataUrl) {
                // Get selected display column content
                const displayColumn = localStorage.getItem('flashcardDisplayColumn') || 'vocabulary';
                const columns = loadColumnConfig();
                const selectedColumn = columns.find(col => col.id === displayColumn);
                const displayContent = currentNote[displayColumn] || '';
                
                // Display image in center area replacing video placeholder
                videoDiv.innerHTML = `
                    <div style="position: relative; text-align: center; height: 100%;">
                        <!-- Column content display area - positioned above -->
                        <div style="
                            position: absolute;
                            top: -120px;
                            left: 0;
                            right: 0;
                            text-align: center;
                            z-index: 10;
                        ">
                            <div style="
                                font-family: 'Courier New', monospace;
                                color: #4CAF50;
                                font-weight: bold;
                                font-size: 18px;
                                text-shadow: 2px 2px 4px rgba(0,0,0,0.8);
                                text-align: center;
                                word-wrap: break-word;
                                max-width: 100%;
                                padding: 5px;
                            ">${displayContent || '(Trống)'}</div>
                        </div>
                        
                        <img src="${imageData.dataUrl}" style="
                            max-width: 100%;
                            max-height: 100%;
                            border-radius: 6px;
                            box-shadow: 0 2px 8px rgba(0,0,0,0.3);
                            object-fit: contain;
                        " alt="Saved screenshot">
                        <div style="
                            position: absolute;
                            bottom: 4px;
                            left: 4px;
                            background: rgba(0,0,0,0.7);
                            color: white;
                            padding: 2px 6px;
                            border-radius: 3px;
                            font-size: 10px;
                        ">
                            📸 ${new Date(imageData.timestamp).toLocaleString()}
                        </div>
                        <div style="
                            position: absolute;
                            top: 4px;
                            right: 4px;
                            background: rgba(0,0,0,0.7);
                            color: white;
                            padding: 2px 6px;
                            border-radius: 3px;
                            font-size: 10px;
                            cursor: pointer;
                        " onclick="viewImageForNote(${currentNote.id})">
                            🔍 Xem full
                        </div>
                        <div style="
                            position: absolute;
                            top: 4px;
                            left: 4px;
                            background: rgba(255, 152, 0, 0.8);
                            color: white;
                            padding: 2px 6px;
                            border-radius: 3px;
                            font-size: 10px;
                        ">
                            🎥 Video khác
                        </div>
                        <button id="flashcardAudioBtn" style="position: absolute; bottom: 8px; right: 8px; background: #ff9800; color: white; border: none; padding: 6px 10px; border-radius: 50%; cursor: pointer; font-size: 14px; box-shadow: 0 2px 4px rgba(0,0,0,0.3); z-index: 10;">🔊</button>
                    </div>
                `;
            } else {
                // Show text content with video info for different video (no image available)
                const displayColumn = localStorage.getItem('flashcardDisplayColumn') || 'vocabulary';
                const columns = loadColumnConfig();
                const selectedColumn = columns.find(col => col.id === displayColumn);
                const displayContent = currentNote[displayColumn] || '';
                
                const urlParts = audioData.url.split('/');
                const videoName = urlParts[urlParts.length - 1] || 'Video khác';
                videoDiv.innerHTML = `
                    <div style="width: 100%; height: 100%; display: flex; flex-direction: column; position: relative;">
                        <!-- Column content display area - positioned above -->
                        <div style="
                            position: absolute;
                            top: -120px;
                            left: 0;
                            right: 0;
                            text-align: center;
                            z-index: 10;
                        ">
                            <div style="
                                font-family: 'Courier New', monospace;
                                color: #4CAF50;
                                font-weight: bold;
                                font-size: 18px;
                                text-shadow: 2px 2px 4px rgba(0,0,0,0.8);
                                text-align: center;
                                word-wrap: break-word;
                                max-width: 100%;
                                padding: 5px;
                            ">${displayContent || '(Trống)'}</div>
                        </div>
                        
                        <!-- Video info placeholder -->
                        <div style="text-align: center; color: #bbb; padding: 20px;">
                            <div style="font-size: 18px; margin-bottom: 5px;">🎥</div>
                            <div style="font-size: 14px; margin-bottom: 4px;">Video từ: ${videoName}</div>
                            <div style="font-size: 12px; color: #888; margin-bottom: 8px;">Thời điểm: ${audioData.start.toFixed(1)}s</div>
                            <div style="font-size: 11px; color: #666; text-align: left; background: #222; padding: 6px; border-radius: 4px; max-width: 90%; margin: 0 auto;">
                                URL: ${audioData.url.length > 50 ? audioData.url.substring(0, 47) + '...' : audioData.url}
                            </div>
                        </div>
                        
                        <button id="flashcardAudioBtn" style="position: absolute; top: 8px; right: 8px; background: #ff9800; color: white; border: none; padding: 6px 10px; border-radius: 50%; cursor: pointer; font-size: 14px; box-shadow: 0 2px 4px rgba(0,0,0,0.3); z-index: 10;">🔊</button>
                    </div>
                `;
            }
            
            // Add audio button event listener for different video
            document.getElementById('flashcardAudioBtn').addEventListener('click', () => {
                const currentNote = flashcardNotes[currentFlashcardIndex];
                if (currentNote && currentNote.audio) {
                    try {
                        const audioData = typeof currentNote.audio === 'string' ? JSON.parse(currentNote.audio) : currentNote.audio;
                        playAudioFromData(audioData);
                    } catch (e) {
                        console.error('Error playing audio:', e);
                    }
                }
            });
        }
    } else {
        // PRIORITY 2: Cross-site video check
        let hasCrossWebsiteVideo = false;
        try {
            const response = await chrome.runtime.sendMessage({
                action: 'getVideoRegistry'
            });
            
            if (response && response.success && response.registry[currentNote.id]) {
                hasCrossWebsiteVideo = true;
            }
        } catch (error) {
            console.warn('Could not check cross-website video in flashcard:', error);
        }
        
        if (hasCrossWebsiteVideo) {
            console.log('Flashcard embedding cross-site video for note:', currentNote.id);
            
            // Use specialized function to embed cross-site video in flashcard center
            const success = await embedCrossSiteVideoInFlashcard(currentNote.id, videoDiv);
            if (success) {
                console.log('Cross-site video embedded in flashcard center (priority 2)');
                return; // Exit early, don't show image fallback
            } else {
                console.error('Failed to embed cross-site video in flashcard');
                // Continue to image fallback if cross-site video fails
            }
        }
        
        // PRIORITY 3: Image fallback when no video is available
        const imageData = currentNote ? await getImageData(currentNote.id) : null;
        
        // Debug log
        console.log('Flashcard debug:', {
            currentNote: currentNote,
            noteId: currentNote?.id,
            imageData: imageData,
            hasImageData: imageData && imageData.dataUrl
        });
        
        // Pause video with optimized handling
        if (mainVideo && !mainVideo.paused) {
            // Use requestAnimationFrame for smoother pause operation
            requestAnimationFrame(() => {
                mainVideo.pause();
            });
            
            // Show visual feedback for auto-pause
            const pauseFeedback = document.createElement('div');
            pauseFeedback.style.cssText = `
                position: fixed;
                top: 20px;
                right: 20px;
                background: rgba(255, 152, 0, 0.9);
                color: white;
                padding: 8px 16px;
                border-radius: 6px;
                font-size: 14px;
                z-index: 1000000001;
                box-shadow: 0 2px 8px rgba(0,0,0,0.3);
                animation: fadeInOut 2s ease-in-out;
            `;
            pauseFeedback.innerHTML = `⏸️ Video paused (no visual content)`;
            
            document.body.appendChild(pauseFeedback);
            
            // Remove feedback after animation
            setTimeout(() => {
                if (pauseFeedback.parentElement) {
                    pauseFeedback.parentElement.removeChild(pauseFeedback);
                }
            }, 2000);
        }
        
        if (imageData && imageData.dataUrl) {
            // Get selected display column content
            const displayColumn = localStorage.getItem('flashcardDisplayColumn') || 'vocabulary';
            const columns = loadColumnConfig();
            const selectedColumn = columns.find(col => col.id === displayColumn);
            const displayContent = currentNote[displayColumn] || '';
            
            // Display saved image (Priority 3)
            videoDiv.innerHTML = `
                <div style="position: relative; text-align: center; height: 100%;">
                    <!-- Column content display area - positioned above -->
                    <div style="
                        position: absolute;
                        top: -120px;
                        left: 0;
                        right: 0;
                        text-align: center;
                        z-index: 10;
                    ">
                        <div style="
                            font-family: 'Courier New', monospace;
                            color: #4CAF50;
                            font-weight: bold;
                            font-size: 18px;
                            text-shadow: 2px 2px 4px rgba(0,0,0,0.8);
                            text-align: center;
                            word-wrap: break-word;
                            max-width: 100%;
                            padding: 5px;
                        ">${displayContent || '(Trống)'}</div>
                    </div>
                    
                    <img src="${imageData.dataUrl}" style="
                        max-width: 100%;
                        max-height: 100%;
                        border-radius: 6px;
                        box-shadow: 0 2px 8px rgba(0,0,0,0.3);
                        object-fit: contain;
                    " alt="Saved screenshot">
                    <div style="
                        position: absolute;
                        bottom: 4px;
                        left: 4px;
                        background: rgba(0,0,0,0.7);
                        color: white;
                        padding: 2px 6px;
                        border-radius: 3px;
                        font-size: 10px;
                    ">
                        📸 ${new Date(imageData.timestamp).toLocaleString()}
                    </div>
                    <div style="
                        position: absolute;
                        top: 4px;
                        right: 4px;
                        background: rgba(0,0,0,0.7);
                        color: white;
                        padding: 2px 6px;
                        border-radius: 3px;
                        font-size: 10px;
                        cursor: pointer;
                    " onclick="viewImageForNote(${currentNote.id})">
                        🔍 Xem full
                    </div>
                    <div style="
                        position: absolute;
                        top: 4px;
                        left: 4px;
                        background: rgba(33, 150, 243, 0.8);
                        color: white;
                        padding: 2px 6px;
                        border-radius: 3px;
                        font-size: 10px;
                    ">
                        📸 Image Fallback
                    </div>
                </div>
            `;
            
            console.log('Flashcard showing image fallback (priority 3)');
            
        } else {
            // Get selected display column content
            const displayColumn = localStorage.getItem('flashcardDisplayColumn') || 'vocabulary';
            const columns = loadColumnConfig();
            const selectedColumn = columns.find(col => col.id === displayColumn);
            const displayContent = currentNote[displayColumn] || '';
            
            // No audio and no image - show placeholder
            videoDiv.innerHTML = `
                <div style="text-align: center; color: #666; padding: 20px; position: relative;">
                    <!-- Column content display area - positioned above -->
                    <div style="
                        position: absolute;
                        top: -120px;
                        left: 0;
                        right: 0;
                        text-align: center;
                        z-index: 10;
                    ">
                        <div style="
                            font-family: 'Courier New', monospace;
                            color: #4CAF50;
                            font-weight: bold;
                            font-size: 18px;
                            text-shadow: 2px 2px 4px rgba(0,0,0,0.8);
                            text-align: center;
                            word-wrap: break-word;
                            max-width: 100%;
                            padding: 5px;
                        ">${displayContent || '(Trống)'}</div>
                    </div>
                    
                    <div style="font-size: 48px; margin-bottom: 10px;">🔇</div>
                    <div style="font-size: 16px; margin-bottom: 8px;">Không có audio</div>
                    <div style="font-size: 12px; color: #888; margin-bottom: 8px;">Video đã tạm dừng</div>
                    <div style="font-size: 11px; color: #777; margin-top: 10px;">
                        💡 Tip: Chụp video frame để lưu context
                    </div>
                </div>
            `;
        }
    }
    
    // Audio button is now embedded in the video area with appropriate styling
    
    // Update button states
    updateNavigationButtons();
}

function updateNavigationButtons() {
    const prevBtn = document.getElementById('prevFlashcard');
    const nextBtn = document.getElementById('nextFlashcard');
    
    if (prevBtn) {
        if (currentFlashcardIndex === 0) {
            prevBtn.style.opacity = '0.5';
            prevBtn.style.cursor = 'not-allowed';
        } else {
            prevBtn.style.opacity = '1';
            prevBtn.style.cursor = 'pointer';
        }
    }
    
    if (nextBtn) {
        if (currentFlashcardIndex === flashcardNotes.length - 1) {
            nextBtn.style.opacity = '0.5';
            nextBtn.style.cursor = 'not-allowed';
        } else {
            nextBtn.style.opacity = '1';
            nextBtn.style.cursor = 'pointer';
        }
    }
}

function playAudioFromData(audioData) {
    if (!audioData || !audioData.url) return;
    
    const isSameVideo = isSameVideoAsAudio(audioData);
    
    console.log('Audio playback check:', { 
        currentUrl: window.location.href, 
        audioUrl: audioData.url, 
        isSameVideo 
    });
    
    if (isSameVideo) {
        // Same video - set up loop and play with optimized performance
        const video = document.querySelector('video');
        if (video) {
            // Force stop any existing loop completely
            if (window.currentLoopHandler) {
                video.removeEventListener('timeupdate', window.currentLoopHandler);
                window.currentLoopHandler = null;
            }
            
            // Clear any existing loop state
            window.currentLoopStart = null;
            window.currentLoopEnd = null;
            window.manualLoopActive = false;
            
            // Reset loop button to inactive state (state 1)
            const loopBtn = document.getElementById('loopBtn');
            if (loopBtn) {
                const loopImg = loopBtn.querySelector('img');
                if (loopImg) loopImg.src = getCachedImageURL('stickers/loop 1.png');
                loopBtn.style.background = '#ff9800';
            }
            
            // Wait a moment to ensure cleanup is complete
            setTimeout(() => {
                // Set up new loop data
                window.currentLoopStart = audioData.start;
                window.currentLoopEnd = audioData.end || (audioData.start + 5); // Default 5 seconds if no end time
                
                // Create optimized loop handler with throttling to prevent lag
                let lastLoopCheck = 0;
                const loopHandler = () => {
                    const now = Date.now();
                    // Throttle loop checks to prevent excessive calls (max 10 times per second)
                    if (now - lastLoopCheck < 100) return;
                    lastLoopCheck = now;
                    
                    if (video.currentTime >= window.currentLoopEnd) {
                        // Use requestAnimationFrame for smoother seeking
                        requestAnimationFrame(() => {
                            video.currentTime = window.currentLoopStart;
                        });
                    }
                };
                
                // Add new loop handler
                video.addEventListener('timeupdate', loopHandler);
                window.currentLoopHandler = loopHandler;
                window.manualLoopActive = true; // Mark loop as active
                
                // Optimize video seeking to prevent stuttering
                const targetTime = audioData.start;
                
                // Use fastSeek if available for better performance
                if (video.fastSeek) {
                    video.fastSeek(targetTime);
                } else {
                    video.currentTime = targetTime;
                }
                
                // Small delay before playing to ensure seeking is complete
                setTimeout(() => {
                    video.play().catch(e => console.log('Play failed:', e));
                }, 50);
                
                // Update loop button to show active state (state 3)
                const loopBtn = document.getElementById('loopBtn');
                if (loopBtn) {
                    const loopImg = loopBtn.querySelector('img');
                    if (loopImg) loopImg.src = getCachedImageURL('stickers/loop 3.png');
                    loopBtn.style.background = 'limegreen';
                }
                
                console.log('New loop activated:', {
                    start: window.currentLoopStart,
                    end: window.currentLoopEnd,
                    url: audioData.url
                });
            }, 200); // Increased delay to ensure complete cleanup
        }
    } else {
        // Different video - open new tab
        let newUrl = audioData.url;
        
        // Handle different video platforms
        if (audioData.url.includes('youtube.com') || audioData.url.includes('youtu.be')) {
            // For YouTube, use &t= parameter
            const separator = audioData.url.includes('?') ? '&' : '?';
            newUrl = audioData.url + separator + 't=' + Math.floor(audioData.start);
        } else {
            // For other platforms, use generic timestamp parameter
            const separator = audioData.url.includes('?') ? '&' : '?';
            newUrl = audioData.url + separator + 't=' + Math.floor(audioData.start);
        }
        
        chrome.runtime.sendMessage({
            action: 'openTab',
            url: newUrl
        });
    }
}

// Helper function to clean up audio handlers and prevent conflicts
function cleanupAudioHandlers(video) {
    // Remove existing audio loop handler if any
    if (window.currentLoopHandler) {
        video.removeEventListener('timeupdate', window.currentLoopHandler);
        window.currentLoopHandler = null;
    }
    
    // Remove main loop handler from showSubtitle if any
    if (window.mainLoopHandler) {
        video.removeEventListener('timeupdate', window.mainLoopHandler);
        window.mainLoopHandler = null;
    }
    
    // Clear all loop-related state
    window.currentLoopStart = null;
    window.currentLoopEnd = null;
    window.manualLoopActive = false;
    
    // Clear any pending audio operations
    if (window.audioTimeout) {
        clearTimeout(window.audioTimeout);
        window.audioTimeout = null;
    }
    
    if (window.audioClickDebounce) {
        clearTimeout(window.audioClickDebounce);
        window.audioClickDebounce = null;
    }
    
    // Reset loop button to inactive state (state 1) and reset internal loop state
    const loopBtn = document.getElementById('loopBtn');
    if (loopBtn) {
        const loopImg = loopBtn.querySelector('img');
        if (loopImg) loopImg.src = getCachedImageURL('stickers/loop 1.png');
        loopBtn.style.background = 'rgba(128,128,128,0.5)';
        
        // Force reset loop state variables in showSubtitle scope
        if (typeof window.resetLoopState === 'function') {
            window.resetLoopState();
        }
    }
    
    console.log('All audio handlers and loop states cleaned up completely');
}

function createAudioButton(noteId, audioData) {
    const button = document.createElement('button');
    button.className = 'audio-btn';
    button.dataset.noteId = noteId;
    
    // Check if we have loop data available
    const loopData = getLoopData();
    const hasAudio = audioData && audioData.start !== undefined;
    
    // Check if currently in loop state (loop is active and completed)
    const isLoopActive = window.manualLoopActive && window.currentLoopStart !== undefined && window.currentLoopEnd !== undefined;
    
    // console.log('Creating audio button:', { noteId, hasAudio, loopData, isLoopActive, audioData });
    
    if (!hasAudio && !loopData && !isLoopActive) {
        // No audio data, no loop data, and not in active loop state - grey save button
        button.textContent = '💾';
        button.style.cssText = `
            background: #666;
            color: white;
            border: none;
            padding: 4px 8px;
            border-radius: 3px;
            cursor: not-allowed;
            font-size: 12px;
            opacity: 0.5;
        `;
        button.disabled = true;
    } else if (!hasAudio && (loopData || isLoopActive)) {
        // No audio data but loop is active and completed - green save button (ready to save)
        button.textContent = '💾';
        button.style.cssText = `
            background: #4caf50;
            color: white;
            border: none;
            padding: 4px 8px;
            border-radius: 3px;
            cursor: pointer;
            font-size: 12px;
            transition: background-color 0.2s ease;
        `;
        button.title = 'Lưu timestamp từ loop đang hoạt động';
        button.onclick = async () => {
            await saveAudioFromLoop(noteId);
            // After saving, change button to blue to indicate saved state
            button.style.background = '#2196f3';
            button.textContent = '▶️';
            button.title = 'Phát timestamp đã lưu';
            // Update the button click handler for play functionality
            button.onclick = () => {
                const video = document.querySelector('video');
                if (video && !video.paused) {
                    // Video is playing - pause it
                    video.pause();
                    button.textContent = '▶️';
                    // Clear loop if it was set by this audio (but preserve manual loops)
                    if (window.currentLoopHandler && !window.manualLoopActive) {
                        cleanupAudioHandlers(video);
                    }
                } else {
                    // Video is paused - play from saved timestamp
                    if (window.audioClickDebounce) {
                        clearTimeout(window.audioClickDebounce);
                    }
                    
                    window.audioClickDebounce = setTimeout(() => {
                        // Get the updated audio data after saving
                        getAudioData(noteId).then(savedAudioData => {
                            if (savedAudioData) {
                                playAudioFromData(savedAudioData);
                                button.textContent = '⏸️';
                            }
                        });
                        window.audioClickDebounce = null;
                    }, 100);
                }
            };
        };
    } else {
        // Has audio data - play/pause button (blue for saved state)
        button.textContent = '▶️';
        
        // Check if it's the same video to determine color
        const isSameVideo = isSameVideoAsAudio(audioData);
        
        // Set color to blue for saved timestamps, orange for different video
        const buttonColor = isSameVideo ? '#2196f3' : '#ff9800'; // Blue for same video, Orange for different video
        
        button.style.cssText = `
            background: ${buttonColor};
            color: white;
            border: none;
            padding: 4px 8px;
            border-radius: 3px;
            cursor: pointer;
            font-size: 12px;
            transition: background-color 0.2s ease;
        `;
        button.title = isSameVideo ? 'Phát timestamp đã lưu' : 'Timestamp từ video khác';
        button.onclick = () => {
            const video = document.querySelector('video');
            if (video && !video.paused) {
                // Video is playing - pause it with optimized handling
                video.pause();
                button.textContent = '▶️';
                // Clear loop if it was set by this audio (but preserve manual loops)
                if (window.currentLoopHandler && !window.manualLoopActive) {
                    cleanupAudioHandlers(video);
                }
            } else {
                // Video is paused or stopped - play from saved timestamp with loop
                // Debounce rapid clicks to prevent lag
                if (window.audioClickDebounce) {
                    clearTimeout(window.audioClickDebounce);
                }
                
                window.audioClickDebounce = setTimeout(() => {
                    playAudioFromData(audioData);
                    button.textContent = '⏸️';
                    window.audioClickDebounce = null;
                }, 100);
            }
        };
    }
    
    return button;
}

function createImageButton(noteId, imageData) {
    const button = document.createElement('button');
    button.className = 'image-btn screenshot-btn';
    button.dataset.noteId = noteId;
    
    const hasImage = imageData && imageData.dataUrl && imageData.source === 'screenshot';
    
    if (!hasImage) {
        // No image data - capture button
        button.textContent = '🎬';
        button.title = 'Chụp khung hình video hiện tại';
        button.style.cssText = `
            background: #9c27b0;
            color: white;
            border: none;
            padding: 4px 8px;
            border-radius: 3px;
            cursor: pointer;
            font-size: 12px;
            margin-left: 2px;
        `;
        button.onclick = () => captureImageForNote(noteId);
    } else {
        // Has image data - view button
        button.textContent = '🖼️';
        button.title = 'Xem ảnh chụp màn hình đã lưu';
        button.style.cssText = `
            background: #607d8b;
            color: white;
            border: none;
            padding: 4px 8px;
            border-radius: 3px;
            cursor: pointer;
            font-size: 12px;
            margin-left: 2px;
        `;
        button.onclick = () => viewImageForNote(noteId);
    }
    
    return button;
}

function createUploadButton(noteId, imageData) {
    const button = document.createElement('button');
    button.className = 'image-btn upload-btn';
    button.dataset.noteId = noteId;
    
    const hasUploadedImage = imageData && imageData.dataUrl && imageData.source === 'upload';
    
    if (!hasUploadedImage) {
        // No uploaded image - upload button
        button.textContent = '📁';
        button.title = 'Upload ảnh từ máy tính';
        button.style.cssText = `
            background: #ff9800;
            color: white;
            border: none;
            padding: 4px 8px;
            border-radius: 3px;
            cursor: pointer;
            font-size: 12px;
            margin-left: 2px;
        `;
        button.onclick = () => uploadImageForNote(noteId);
    } else {
        // Has uploaded image - view button
        button.textContent = '🖼️';
        button.title = 'Xem ảnh upload đã lưu';
        button.style.cssText = `
            background: #607d8b;
            color: white;
            border: none;
            padding: 4px 8px;
            border-radius: 3px;
            cursor: pointer;
            font-size: 12px;
            margin-left: 2px;
        `;
        button.onclick = () => viewImageForNote(noteId);
    }
    
    return button;
}

async function captureImageForNote(noteId) {
    let loadingNotification = null;
    
    try {
        // Show loading notification
        loadingNotification = document.createElement('div');
        loadingNotification.textContent = 'Đang chụp khung hình video...';
        loadingNotification.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: rgba(0, 0, 0, 0.8);
            color: white;
            padding: 12px 24px;
            border-radius: 4px;
            font-size: 14px;
            z-index: 999999999;
            pointer-events: none;
        `;
        document.body.appendChild(loadingNotification);
        
        // Try to load html2canvas library first
        try {
            await loadHtml2Canvas();
            console.log('html2canvas library loaded successfully');
        } catch (libError) {
            console.warn('Failed to load html2canvas:', libError);
            loadingNotification.textContent = 'Đang thử phương pháp khác...';
        }
        
        // Capture video frame
        const imageDataUrl = await captureCurrentVideoFrame();
        
        // Remove loading notification
        if (loadingNotification && loadingNotification.parentElement) {
            document.body.removeChild(loadingNotification);
            loadingNotification = null;
        }
        
        // Create image data object
        const imageData = {
            dataUrl: imageDataUrl,
            timestamp: new Date().toISOString(),
            url: window.location.href,
            pageTitle: document.title,
            source: 'screenshot',
            filename: `cheemsub-${noteId}-screenshot-${new Date().toISOString().replace(/[:.]/g, '-')}.jpg`
        };
        
        // Save image data to IndexedDB as primary storage
        try {
            await saveImageData(noteId, imageData);
            console.log('✅ Screenshot saved successfully to IndexedDB');
            
            // Verify the data was saved correctly
            const savedImageData = await getImageData(noteId);
            console.log('Screenshot verification:', {
                noteId: noteId,
                hasImageData: !!savedImageData,
                hasDataUrl: !!(savedImageData && savedImageData.dataUrl),
                timestamp: savedImageData ? savedImageData.timestamp : 'none',
                size: savedImageData && savedImageData.dataUrl ? `${Math.round(savedImageData.dataUrl.length / 1024)}KB` : 'unknown'
            });
            
            // Also save to screenshot storage collection for better organization
            await saveScreenshotToStorage(noteId, imageData);
            
        } catch (error) {
            console.error('❌ Failed to save screenshot to IndexedDB:', error);
            throw error; // Re-throw to be caught by the outer catch block
        }
        
        // Generate filename with video info
        const video = document.querySelector('video');
        const currentTime = video ? Math.floor(video.currentTime) : 0;
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `cheemsub-${noteId}-${currentTime}s-${timestamp}.jpg`;
        
        // Optional: Save to local folder (user can disable this if they prefer IndexedDB only)
        const saveToLocal = await getScreenshotPreference('saveToLocal');
        if (saveToLocal !== false) { // Default to true
            await saveImageToLocalFolder(imageDataUrl, filename);
        }
        
        // Show success notification with IndexedDB focus
        showScreenshotSuccessNotification(imageData, filename);
        
        // Update both screenshot and upload buttons for this note
        await updateImageButtonsForNote(noteId);
        
        // If flashcard is open, refresh it to show the new image
        const flashcardWindow = document.getElementById('flashcardWindow');
        if (flashcardWindow && flashcardWindow.style.display !== 'none') {
            console.log('Updating flashcard to show new image...');
            // Update flashcard data without full reload
            flashcardNotes = await loadVocabularyNotes();
            await renderFlashcardContent();
        }
        
    } catch (error) {
        console.error('Image capture failed:', error);
        
        // Remove loading notification if still present
        if (loadingNotification && loadingNotification.parentElement) {
            document.body.removeChild(loadingNotification);
        }
        
        // Show detailed error notification
        const errorNotification = document.createElement('div');
        let errorMessage = 'Không thể chụp video frame. ';
        
        if (error.message.includes('video')) {
            errorMessage += 'Không tìm thấy video hoặc video chưa sẵn sàng. ';
        } else if (error.message.includes('html2canvas')) {
            errorMessage += 'Thư viện chụp ảnh không tải được. ';
        } else if (error.message.includes('permission')) {
            errorMessage += 'Không có quyền truy cập. ';
        } else if (error.message.includes('timeout')) {
            errorMessage += 'Hết thời gian chờ. ';
        }
        
        errorMessage += 'Vui lòng đảm bảo video đang phát và thử lại.';
        
        errorNotification.innerHTML = `
            <div style="text-align: center; padding: 10px;">
                <div style="font-size: 16px; margin-bottom: 8px;">❌ Lỗi chụp ảnh</div>
                <div style="font-size: 12px; margin-bottom: 8px;">${errorMessage}</div>
                <div style="font-size: 11px; color: #ccc;">
                    Lỗi: ${error.message}
                </div>
            </div>
        `;
        
        errorNotification.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: rgba(255, 0, 0, 0.9);
            color: white;
            padding: 12px 24px;
            border-radius: 4px;
            font-size: 14px;
            z-index: 999999999;
            pointer-events: none;
            max-width: 300px;
            border: 2px solid #ff5555;
        `;
        
        document.body.appendChild(errorNotification);
        setTimeout(() => {
            if (errorNotification.parentElement) {
                document.body.removeChild(errorNotification);
            }
        }, 5000);
    }
}

async function uploadImageForNote(noteId) {
    try {
        // Create file input element
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.style.display = 'none';
        
        // Wait for file selection
        const selectedFile = await new Promise((resolve, reject) => {
            input.onchange = (e) => {
                const file = e.target.files[0];
                if (file) {
                    resolve(file);
                } else {
                    reject(new Error('No file selected'));
                }
            };
            
            input.oncancel = () => {
                reject(new Error('File selection cancelled'));
            };
            
            document.body.appendChild(input);
            input.click();
            document.body.removeChild(input);
        });
        
        // Convert file to data URL
        const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.onerror = reject;
            reader.readAsDataURL(selectedFile);
        });
        
        // Create image data object
        const imageData = {
            dataUrl: dataUrl,
            timestamp: new Date().toISOString(),
            url: window.location.href,
            pageTitle: document.title,
            source: 'upload',
            filename: selectedFile.name,
            fileSize: selectedFile.size,
            fileType: selectedFile.type,
            originalPath: selectedFile.webkitRelativePath || selectedFile.name
        };
        
        // Save image data to IndexedDB
        await saveImageData(noteId, imageData);
        console.log('✅ Uploaded image saved successfully');
        
        // Update both screenshot and upload buttons for this note
        await updateImageButtonsForNote(noteId);
        
        // If flashcard is open, refresh it to show the new image
        const flashcardWindow = document.getElementById('flashcardWindow');
        if (flashcardWindow && flashcardWindow.style.display !== 'none') {
            console.log('Updating flashcard to show new uploaded image...');
            flashcardNotes = await loadVocabularyNotes();
            await renderFlashcardContent();
        }
        
        // Show success notification
        showNotification('✅ Ảnh đã được upload và lưu thành công!', 'success');
        
    } catch (error) {
        console.error('Error uploading image:', error);
        if (error.message !== 'No file selected' && error.message !== 'File selection cancelled') {
            showNotification('❌ Lỗi khi upload ảnh: ' + error.message, 'error');
        }
    }
}

// Function to update both screenshot and upload buttons for a specific note
async function updateImageButtonsForNote(noteId) {
    try {
        const imageData = await getImageData(noteId);
        
        // Update screenshot button
        const screenshotBtn = document.querySelector(`[data-note-id="${noteId}"].screenshot-btn`);
        if (screenshotBtn) {
            const hasScreenshot = imageData && imageData.dataUrl && imageData.source === 'screenshot';
            if (hasScreenshot) {
                screenshotBtn.textContent = '🖼️';
                screenshotBtn.title = 'Xem ảnh chụp màn hình đã lưu';
                screenshotBtn.style.background = '#607d8b';
                screenshotBtn.onclick = () => viewImageForNote(noteId);
            } else {
                screenshotBtn.textContent = '🎬';
                screenshotBtn.title = 'Chụp khung hình video hiện tại';
                screenshotBtn.style.background = '#9c27b0';
                screenshotBtn.onclick = () => captureImageForNote(noteId);
            }
        }
        
        // Update upload button
        const uploadBtn = document.querySelector(`[data-note-id="${noteId}"].upload-btn`);
        if (uploadBtn) {
            const hasUpload = imageData && imageData.dataUrl && imageData.source === 'upload';
            if (hasUpload) {
                uploadBtn.textContent = '🖼️';
                uploadBtn.title = 'Xem ảnh upload đã lưu';
                uploadBtn.style.background = '#607d8b';
                uploadBtn.onclick = () => viewImageForNote(noteId);
            } else {
                uploadBtn.textContent = '📁';
                uploadBtn.title = 'Upload ảnh từ máy tính';
                uploadBtn.style.background = '#ff9800';
                uploadBtn.onclick = () => uploadImageForNote(noteId);
            }
        }
        
        console.log('✅ Updated image buttons for note:', noteId);
    } catch (error) {
        console.error('Failed to update image buttons for note:', noteId, error);
    }
}

async function viewImageForNote(noteId) {
    const imageData = await getImageData(noteId);
    if (!imageData || !imageData.dataUrl) return;
    
    // Create image viewer modal
    const modal = document.createElement('div');
    modal.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        background: rgba(0, 0, 0, 0.9);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 999999999;
        cursor: pointer;
    `;
    
    const img = document.createElement('img');
    img.src = imageData.dataUrl;
    img.style.cssText = `
        max-width: 90%;
        max-height: 90%;
        border-radius: 8px;
        box-shadow: 0 4px 20px rgba(0,0,0,0.5);
    `;
    
    const info = document.createElement('div');
    const sourceText = imageData.source === 'screenshot' ? 'Chụp màn hình' : (imageData.source === 'upload' ? 'Upload từ máy tính' : 'Không rõ nguồn');
    info.innerHTML = `
        <div style="position: absolute; top: 20px; left: 20px; color: white; font-size: 14px;">
            <div>Nguồn: ${sourceText}</div>
            <div>Thời gian: ${new Date(imageData.timestamp).toLocaleString()}</div>
            ${imageData.filename ? `<div>File: ${imageData.filename}</div>` : ''}
            <div>Từ: ${imageData.url}</div>
        </div>
        <button style="position: absolute; top: 20px; right: 20px; background: transparent; border: none; cursor: pointer; padding: 8px; border-radius: 4px; transition: background 0.2s ease;" 
                onmouseover="this.style.background='rgba(255,255,255,0.1)'" onmouseout="this.style.background='transparent'">
            <img src="${getCachedImageURL('stickers/close.png')}" style="width: 20px; height: 20px;" alt="close" class="close-icon">
        </button>
    `;
    
    modal.appendChild(img);
    modal.appendChild(info);
    
    // Fix button images in modal
    fixButtonImages(modal);
    
    // Close on click
    modal.onclick = () => {
        document.body.removeChild(modal);
    };
    
    // Close on ESC
    const handleEsc = (e) => {
        if (e.key === 'Escape') {
            document.body.removeChild(modal);
            document.removeEventListener('keydown', handleEsc);
        }
    };
    document.addEventListener('keydown', handleEsc);
    
    document.body.appendChild(modal);
}

async function saveAudioFromLoop(noteId) {
    const loopData = getLoopData();
    if (!loopData) return;
    
    const audioData = {
        start: loopData.start,
        end: loopData.end,
        url: loopData.url
    };
    
    await saveAudioData(noteId, audioData);
    
    // Update only the specific audio button instead of re-rendering entire table
    await updateAudioButtonForNote(noteId);
    
    // If flashcard is open, refresh it to show the new audio
    const flashcardWindow = document.getElementById('flashcardWindow');
    if (flashcardWindow && flashcardWindow.style.display !== 'none') {
        console.log('Updating flashcard to show new audio...');
        flashcardNotes = await loadVocabularyNotes();
        await renderFlashcardContent();
    }
    
    // Show success message
    const notification = document.createElement('div');
    notification.textContent = 'Audio saved successfully!';
    notification.style.cssText = `
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        background: rgba(0, 0, 0, 0.8);
        color: white;
        padding: 8px 16px;
        border-radius: 4px;
        font-size: 14px;
        z-index: 999999999;
        pointer-events: none;
    `;
    document.body.appendChild(notification);
    setTimeout(() => {
        if (notification.parentElement) {
            document.body.removeChild(notification);
        }
    }, 1500);
}

function renderColumnConfig() {
    const columns = loadColumnConfig();
    const configContainer = document.querySelector('#columnConfig');
    if (!configContainer) return;
    
    configContainer.innerHTML = '';
    
    columns.forEach((column, index) => {
        const columnDiv = document.createElement('div');
        columnDiv.classList.add('column-item');
        columnDiv.draggable = true;
        columnDiv.dataset.columnId = column.id;
        columnDiv.style.cssText = `
            display: flex;
            align-items: center;
            background: #333;
            padding: 5px;
            border-radius: 3px;
            gap: 5px;
            cursor: move;
            transition: background-color 0.2s;
        `;
        
        columnDiv.innerHTML = `
            <span style="color: #999; cursor: move; font-family: 'DotGothic16', monospace;">≡</span>
            <input type="text" value="${column.name}" 
                   data-column-id="${column.id}"
                   style="background: transparent; border: 1px solid #555; color: white; padding: 2px 5px; border-radius: 2px; width: 80px; font-family: 'DotGothic16', monospace;"
                   ${column.id === 'index' ? 'readonly title="Cột số thứ tự không thể chỉnh sửa"' : ''}>
            ${(column.id !== 'index' && column.id !== 'audio' && column.id !== 'video' && columns.length > 2) ? 
                `<button class="delete-column-btn" data-column-id="${column.id}" 
                         style="background: transparent; border: none; padding: 4px; border-radius: 2px; cursor: pointer; display: flex; align-items: center; justify-content: center; width: 20px; height: 20px; transition: background 0.2s ease;" 
                         onmouseover="this.style.background='rgba(255,255,255,0.1)'" onmouseout="this.style.background='transparent'">
                    <img src="${getCachedImageURL('stickers/close.png')}" style="width: 12px; height: 12px;" alt="delete" class="close-icon">
                </button>` : ''}
        `;
        
        configContainer.appendChild(columnDiv);
    });
    
    // Fix button images for newly created elements
    fixButtonImages(configContainer);
    
    // Add drag and drop functionality
    addColumnDragAndDrop();
    
    // Add event listeners for column name changes
    document.querySelectorAll('#columnConfig input[data-column-id]').forEach(input => {
        input.addEventListener('blur', function() {
            const columnId = this.dataset.columnId;
            
            // Skip readonly columns
            if (this.hasAttribute('readonly')) return;
            
            const newName = this.value.trim();
            if (newName) {
                updateColumnName(columnId, newName);
                renderNoteTable();
            }
        });
    });
    
    // Add event listeners for column deletion
    document.querySelectorAll('#columnConfig .delete-column-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            const columnId = this.dataset.columnId;
            if (confirm('Bạn có chắc muốn xóa cột này?')) {
                deleteColumn(columnId);
                renderColumnConfig();
                renderNoteTable();
            }
        });
    });
}

// Cache để tránh re-render không cần thiết
let tableRenderCache = {
    lastNotesHash: null,
    lastColumnsHash: null,
    isTableRendered: false
};

// Debounced auto-resize để tránh quá nhiều DOM operations
const debouncedAutoResize = (function() {
    const timeouts = new WeakMap();
    const lastHeights = new WeakMap();
    return function(textarea) {
        // Skip if height hasn't changed significantly
        const currentScrollHeight = textarea.scrollHeight;
        const lastHeight = lastHeights.get(textarea);
        if (lastHeight && Math.abs(currentScrollHeight - lastHeight) < 5) {
            return;
        }
        
        clearTimeout(timeouts.get(textarea));
        timeouts.set(textarea, setTimeout(() => {
            const newHeight = Math.min(Math.max(textarea.scrollHeight, 18), 150);
            textarea.style.height = 'auto';
            textarea.style.height = newHeight + 'px';
            lastHeights.set(textarea, newHeight);
            
            // Update overflow
            if (textarea.scrollHeight > 150) {
                textarea.style.overflowY = 'auto';
            } else {
                textarea.style.overflowY = 'hidden';
            }
        }, 50)); // Increased debounce time for better performance
    };
})();

// Fast render function cho performance tốt hơn
async function fastRenderNoteTable() {
    // Check if flashcard is open - avoid rendering conflicts
    const flashcardWindow = document.getElementById('flashcardWindow');
    if (flashcardWindow && flashcardWindow.style.display !== 'none') {
        console.log('Skipping table render - flashcard is open');
        return;
    }
    
    const notes = await loadVocabularyNotes();
    const columns = loadColumnConfig();
    const tableHeader = document.querySelector('#tableHeader');
    const tableBody = document.querySelector('#noteTable tbody');
    
    if (!tableHeader || !tableBody) return;
    
    // Create hash để check có cần re-render không
    const notesHash = JSON.stringify(notes).length;
    const columnsHash = JSON.stringify(columns).length;
    
    // Chỉ render lại khi data thay đổi
    if (tableRenderCache.lastNotesHash === notesHash && 
        tableRenderCache.lastColumnsHash === columnsHash && 
        tableRenderCache.isTableRendered) {
        return;
    }
    
    // Render column config chỉ khi columns thay đổi
    if (tableRenderCache.lastColumnsHash !== columnsHash) {
        renderColumnConfig();
    }
    
    // Sử dụng DocumentFragment để batch DOM operations
    const headerFragment = document.createDocumentFragment();
    const bodyFragment = document.createDocumentFragment();
    
    // Render table header
    tableHeader.innerHTML = '';
    const headerRow = document.createElement('tr');
    headerRow.style.background = '#333';
    
    columns.forEach(column => {
        const th = document.createElement('th');
        th.style.cssText = 'border: 1px solid #555; padding: 6px 8px; text-align: left; color: white; background: #333; position: sticky; top: 0; z-index: 11; font-size: 13px; font-family: "DotGothic16", monospace;';
        th.textContent = column.name;
        headerRow.appendChild(th);
    });
    
    // Add header for delete column
    const deleteHeader = document.createElement('th');
    deleteHeader.style.cssText = 'border: 1px solid #555; padding: 6px 8px; text-align: center; color: white; width: 35px; background: #333; position: sticky; top: 0; z-index: 11; font-size: 13px; font-family: "DotGothic16", monospace;';
    deleteHeader.textContent = '❌';
    headerRow.appendChild(deleteHeader);
    
    headerFragment.appendChild(headerRow);
    tableHeader.appendChild(headerFragment);
    
    // Render table body
    tableBody.innerHTML = '';
    
    // Use Promise.all to handle async operations for all notes
    const notePromises = notes.map(async (note) => {
        const row = document.createElement('tr');
        
        for (const column of columns) {
            const td = document.createElement('td');
            td.style.cssText = 'border: 1px solid #555; padding: 6px; position: relative;';
            
            const value = note[column.id] || '';
            
            if (column.id === 'index') {
                // Special handling for index column - show row number
                const noteIndex = notes.findIndex(n => String(n.id) === String(note.id)) + 1;
                td.style.cssText += ' text-align: center; font-weight: bold; color: #888; width: 40px; font-family: "DotGothic16", monospace;';
                td.textContent = noteIndex;
            } else if (column.id === 'audio' || column.type === 'audio') {
                // Special handling for audio column - include both audio and image buttons
                td.style.cssText += ' text-align: center; width: 80px; background: #2a2a2a;';
                
                // Get audio data from storage (for imported data and recorded timestamps)
                let audioData = null;
                try {
                    audioData = await getAudioData(note.id);
                } catch (e) {
                    console.error('Error getting audio data for note', note.id, e);
                    audioData = null;
                }
                
                // Properly await image data retrieval
                let imageData = null;
                try {
                    imageData = await getImageData(note.id);
                } catch (e) {
                    console.error('Error getting image data for note', note.id, e);
                    imageData = null;
                }
                
                // Create button container
                const buttonContainer = document.createElement('div');
                buttonContainer.style.cssText = 'display: flex; gap: 2px; align-items: center; justify-content: center;';
                
                // Add audio button (timestamp recording/playback)
                const audioBtn = createAudioButton(note.id, audioData);
                buttonContainer.appendChild(audioBtn);
                
                // Add image button (screenshot capture/view)
                const imageBtn = createImageButton(note.id, imageData);
                buttonContainer.appendChild(imageBtn);
                
                // Add upload button (upload image from computer)
                const uploadBtn = createUploadButton(note.id, imageData);
                buttonContainer.appendChild(uploadBtn);
                
                td.appendChild(buttonContainer);
            } else if (column.id === 'video' || column.type === 'video') {
                // Special handling for video column - video recording/playback button
                td.style.cssText += ' text-align: center; width: 40px; background: #2a2a2a;';
                
                // Get video data from storage
                let videoData = null;
                try {
                    videoData = await getVideoData(note.id);
                } catch (e) {
                    console.error('Error getting video data for note', note.id, e);
                    videoData = null;
                }
                
                // Add video button (video recording/playback)
                const videoBtn = createVideoButton(note.id, videoData);
                td.appendChild(videoBtn);
            } else {
                // Regular column handling - create textarea element directly for better event binding
                const textarea = document.createElement('textarea');
                textarea.setAttribute('data-note-id', note.id);
                textarea.setAttribute('data-field', column.id);
                textarea.value = value;
                textarea.style.cssText = `
                    width: 100%; 
                    min-height: 18px; 
                    border: 1px solid transparent; 
                    background: rgba(0,0,0,0.3); 
                    color: white; 
                    padding: 3px; 
                    resize: vertical; 
                    overflow: hidden; 
                    padding-bottom: 20px; 
                    font-size: 12px; 
                    font-family: 'DotGothic16', monospace;
                    outline: none;
                    cursor: text;
                    user-select: text;
                    pointer-events: auto;
                    z-index: 999;
                `;
                
                // Add focus styling
                textarea.addEventListener('focus', function() {
                    this.style.border = '1px solid #4CAF50';
                    this.style.background = 'rgba(0,0,0,0.6)';
                });
                
                textarea.addEventListener('blur', function() {
                    this.style.border = '1px solid transparent';
                    this.style.background = 'rgba(0,0,0,0.3)';
                });
                
                const copyBtn = document.createElement('button');
                copyBtn.className = 'copy-btn';
                copyBtn.setAttribute('data-text', value);
                copyBtn.innerHTML = `
                    <img src="${getCachedImageURL('stickers/copy.png')}" style="width: 12px; height: 12px;">
                `;
                copyBtn.style.cssText = `
                    position: absolute; 
                    right: 2px; 
                    bottom: 2px; 
                    background: rgba(0,0,0,0.7); 
                    border: none; 
                    padding: 2px; 
                    cursor: pointer; 
                    border-radius: 2px;
                `;
                
                td.appendChild(textarea);
                td.appendChild(copyBtn);
            }
            
            row.appendChild(td);
        }
        
        // Add delete button outside the last column
        const deleteCell = document.createElement('td');
        deleteCell.style.cssText = 'border: 1px solid #555; padding: 6px; width: 35px; text-align: center;';
        deleteCell.innerHTML = `
            <button class="delete-btn" data-note-id="${note.id}" 
                   style="background: transparent; border: none; padding: 4px; border-radius: 2px; cursor: pointer; display: flex; align-items: center; justify-content: center; width: 24px; height: 24px; transition: background 0.2s ease;"
                   onmouseover="this.style.background='rgba(255,255,255,0.1)'" onmouseout="this.style.background='transparent'">
                <img src="${getCachedImageURL('stickers/close.png')}" style="width: 14px; height: 14px;" alt="delete" class="close-icon">
            </button>
        `;
        row.appendChild(deleteCell);
        
        return row;
    });
    
    // Wait for all async operations to complete
    const renderedRows = await Promise.all(notePromises);
    
    // Append all rows to the fragment
    renderedRows.forEach(row => {
        bodyFragment.appendChild(row);
    });
    
    // Batch append to DOM
    tableBody.appendChild(bodyFragment);
    
    // Fix button images in newly rendered table
    fixButtonImages(tableBody);
    
    // Setup event listeners immediately - no async delay for better reliability
    setupTableEventListeners();
    
    // Auto-scroll to bottom to show newest entries
    const tableContainer = document.querySelector('#noteTable').parentElement;
    const noteSheetHeader = document.querySelector('#noteSheetHeader');
    
    if (notes.length > 0) {
        setTimeout(() => {
            // Scroll table container to bottom
            if (tableContainer) {
                tableContainer.scrollTop = tableContainer.scrollHeight;
            }
            // Scroll outer vocabulary sheet container to bottom
            if (noteSheetHeader) {
                noteSheetHeader.scrollTop = noteSheetHeader.scrollHeight;
            }
        }, 100); // Small delay to ensure DOM is updated
    }
    
    // Update cache
    tableRenderCache.lastNotesHash = notesHash;
    tableRenderCache.lastColumnsHash = columnsHash;
    tableRenderCache.isTableRendered = true;
}

// Tách riêng event listeners setup để optimize
function setupTableEventListeners() {
    // Add event listeners for textareas - improved error handling and timing
    document.querySelectorAll('#noteTable textarea[data-note-id]').forEach(textarea => {
        // Remove any existing listeners first to prevent duplicates
        textarea.removeEventListener('input', handleTextareaInput);
        textarea.removeEventListener('blur', handleTextareaBlur);
        textarea.removeEventListener('keydown', handleTextareaKeydown);
        textarea.removeEventListener('keyup', handleTextareaKeyup);
        
        // Add new listeners
        textarea.addEventListener('input', handleTextareaInput);
        textarea.addEventListener('blur', handleTextareaBlur);
        textarea.addEventListener('keydown', handleTextareaKeydown);
        textarea.addEventListener('keyup', handleTextareaKeyup);
        
        // Make textarea focusable and ensure it can receive input
        textarea.tabIndex = 0;
        
        // Add click handler to ensure focus
        textarea.addEventListener('click', function(e) {
            e.stopPropagation(); // Prevent event bubbling
            this.focus();
        });
        
        // Initial resize
        autoResizeTextarea(textarea);
    });
    
    // Add event listeners for copy buttons
    document.querySelectorAll('#noteTable .copy-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            copyToClipboard(this.dataset.text);
        });
    });
    
    // Add event listeners for delete buttons
    document.querySelectorAll('#noteTable .delete-btn').forEach(btn => {
        btn.addEventListener('click', async function() {
            if (confirm('Xóa dòng này?')) {
                const noteId = this.dataset.noteId;
                await deleteVocabularyNote(noteId);
                
                // Remove row from DOM directly
                const row = this.closest('tr');
                if (row) {
                    row.remove();
                    updateIndexNumbers();
                }
            }
        });
    });
}

// Debounced save function for better performance
const debouncedSaveNote = (function() {
    const timeouts = new WeakMap();
    return function(textarea, noteId, field, value) {
        clearTimeout(timeouts.get(textarea));
        timeouts.set(textarea, setTimeout(() => {
            updateVocabularyNote(noteId, field, value);
        }, 300)); // Save after 300ms of no typing
    };
})();

// Event handler functions for vocabulary table textareas
function handleTextareaInput(e) {
    const textarea = e.target;
    
    // Stop event propagation to prevent conflicts
    e.stopPropagation();
    
    // Use debounced auto-resize for better performance
    debouncedAutoResize(textarea);
    
    // Get values
    const noteId = textarea.dataset.noteId;
    const field = textarea.dataset.field;
    const value = textarea.value;
    
    if (noteId && field) {
        // Update copy button immediately for better UX
        const copyBtn = textarea.parentElement.querySelector('.copy-btn');
        if (copyBtn) {
            copyBtn.setAttribute('data-text', value);
        }
        
        // Debounce the save operation to reduce lag
        debouncedSaveNote(textarea, noteId, field, value);
    }
}

function handleTextareaBlur(e) {
    const textarea = e.target;
    
    // Stop event propagation to prevent conflicts
    e.stopPropagation();
    
    const noteId = textarea.dataset.noteId;
    const field = textarea.dataset.field;
    const value = textarea.value;
    
    if (noteId && field) {
        updateVocabularyNote(noteId, field, value);
        
        // Update copy button data-text
        const copyBtn = textarea.parentElement.querySelector('.copy-btn');
        if (copyBtn) {
            copyBtn.setAttribute('data-text', value);
        }
    }
}

function handleTextareaKeydown(e) {
    // Prevent keyboard conflicts with global handlers
    e.stopPropagation();
    
    // Handle Enter key for better UX
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        e.target.blur(); // Save the current input and move to next
    }
}

function handleTextareaKeyup(e) {
    // Prevent keyboard conflicts with global handlers
    e.stopPropagation();
}

// Auto-resize textarea function
function autoResizeTextarea(textarea) {
    if (!textarea) return;
    
    // Reset height to get accurate scrollHeight
    textarea.style.height = 'auto';
    
    // Set height based on content
    const scrollHeight = textarea.scrollHeight;
    const minHeight = 18;
    const maxHeight = 150; // Limit max height
    
    const newHeight = Math.min(Math.max(scrollHeight, minHeight), maxHeight);
    textarea.style.height = newHeight + 'px';
    
    // Show/hide scrollbar based on content
    if (scrollHeight > maxHeight) {
        textarea.style.overflowY = 'auto';
    } else {
        textarea.style.overflowY = 'hidden';
    }
}

// Function to resize vocabulary table and save size
function resizeVocabularyTable(width, height) {
    const noteSheet = document.getElementById('noteSheet');
    if (!noteSheet) return;
    
    // Apply new size
    noteSheet.style.width = width;
    noteSheet.style.height = height;
    
    // Save new size to localStorage  
    const currentPosition = loadNoteSheetPosition();
    const newPosition = {
        ...currentPosition,
        width: width,
        height: height
    };
    saveNoteSheetPosition(newPosition);
    
    // Update button states to show current size
    updateResizeButtonStates(width, height);
    
    console.log(`Vocabulary table resized to ${width} x ${height}`);
}

// Function to update resize button states
function updateResizeButtonStates(width, height) {
    const buttons = {
        'resizeSmallBtn': { width: '600px', height: '450px' },
        'resizeMediumBtn': { width: '900px', height: '675px' }, 
        'resizeLargeBtn': { width: '1200px', height: '900px' }
    };
    
    Object.keys(buttons).forEach(btnId => {
        const btn = document.getElementById(btnId);
        if (btn) {
            const isActive = buttons[btnId].width === width && buttons[btnId].height === height;
            btn.style.background = isActive ? 'rgba(76, 175, 80, 0.3)' : 'rgba(255, 255, 255, 0.1)';
            btn.style.borderColor = isActive ? 'rgba(76, 175, 80, 0.6)' : 'rgba(255, 255, 255, 0.3)';
        }
    });
}

// Fallback function cho compatibility
async function renderNoteTable() {
    // Check if flashcard is open - avoid rendering conflicts  
    const flashcardWindow = document.getElementById('flashcardWindow');
    if (flashcardWindow && flashcardWindow.style.display !== 'none') {
        console.log('Skipping table render - flashcard is open');
        return;
    }
    
    // Invalidate cache
    tableRenderCache.isTableRendered = false;
    await fastRenderNoteTable();
}

function createNoteSheet() {
    const noteSheet = document.createElement('div');
    noteSheet.id = 'noteSheet';
    
    // Load saved position or use default
    const savedPosition = loadNoteSheetPosition();
    
    noteSheet.style.cssText = `
        position: fixed;
        top: ${savedPosition.top};
        left: ${savedPosition.left};
        ${savedPosition.transform ? `transform: ${savedPosition.transform};` : ''}
        width: ${savedPosition.width || '900px'};
        height: ${savedPosition.height || '675px'};
        background: transparent;
        padding: 0;
        z-index: 999999999;
        display: none;
        color: white;
        font-family: 'DotGothic16', monospace;
        overflow: hidden;
        min-width: 350px;
        min-height: 250px;
    `;
    
    noteSheet.innerHTML = `
        <!-- Brown background layer (bottom layer) -->
        <div style="
            position: absolute;
            top: 12%;
            left: 5.5%;
            right: 5.5%;
            bottom: 20%;
            background: rgba(45, 35, 25, 0.85);
            border-radius: 8px;
            z-index: 1;
        "></div>
        
        <!-- TV Content Container (middle layer) -->
        <div style="
            position: absolute;
            top: 12%;
            left: 5.5%;
            right: 5.5%;
            bottom: 20%;
            padding: 12px;
            overflow-y: auto;
            cursor: move;
            z-index: 2;
        " id="noteSheetHeader">
            <!-- Close button positioned on TV frame (top layer) -->
            <button id="closeNoteBtn" style="
                position: absolute;
                top: -35px;
                right: -20px;
                background: #d32f2f;
                color: white;
                border: none;
                width: 24px;
                height: 24px;
                border-radius: 50%;
                cursor: pointer;
                font-size: 12px;
                display: flex;
                align-items: center;
                justify-content: center;
                z-index: 10;
                font-weight: bold;
                transition: all 0.2s ease;
            " onmouseover="this.style.background='#f44336'; this.style.transform='scale(1.1)'" 
               onmouseout="this.style.background='#d32f2f'; this.style.transform='scale(1)'">
                <img src="${getCachedImageURL('stickers/close.png')}" style="width: 14px; height: 14px;" alt="close" class="close-icon">
            </button>
            <div style="margin-bottom: 10px; padding: 8px; background: #222; border-radius: 5px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                    <span style="color: white; font-weight: bold; font-size: 13px; font-family: 'DotGothic16', monospace;">Cấu hình cột:</span>
                    <div style="display: flex; gap: 6px;">
                        <button id="importCacheBtn" 
                                style="background: #ff9800; color: white; border: none; padding: 4px 8px; border-radius: 3px; cursor: pointer; font-size: 12px; font-family: 'DotGothic16', monospace;">📥 Import</button>
                        <button id="exportCacheBtn" 
                                style="background: #4caf50; color: white; border: none; padding: 4px 8px; border-radius: 3px; cursor: pointer; font-size: 12px; font-family: 'DotGothic16', monospace;">📤 Export</button>
                        <button id="addColumnBtn" 
                                style="background: #2196f3; color: white; border: none; padding: 4px 8px; border-radius: 3px; cursor: pointer; font-size: 12px; font-family: 'DotGothic16', monospace;">+ Thêm cột</button>
                    </div>
                </div>
                <div id="columnConfig" style="display: flex; flex-wrap: wrap; gap: 10px;"></div>
            </div>
            
            <div style="max-height: 280px; overflow-y: auto; border: 1px solid #555; border-radius: 4px; margin-bottom: 10px;">
                <table id="noteTable" style="width: 100%; border-collapse: collapse; color: white;">
                    <thead id="tableHeader" style="position: sticky; top: 0; z-index: 10; background: #333;"></thead>
                    <tbody></tbody>
                </table>
            </div>
            
            <div style="display: flex; justify-content: space-between; align-items: center;">
                <div style="display: flex; gap: 10px;">
                    <button id="addRowBtn" 
                            style="background: transparent; border: none; padding: 6px; border-radius: 4px; cursor: pointer; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; transition: all 0.2s ease;" 
                            title="Add Row">
                        <img src="${getCachedImageURL('stickers/add.png')}" style="max-width: 28px; max-height: 28px; width: auto; height: auto; pointer-events: none;" alt="add">
                    </button>
                    <button id="exportExcelBtn" 
                            style="background: transparent; border: none; padding: 6px; border-radius: 4px; cursor: pointer; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; transition: all 0.2s ease;" 
                            title="Export Excel">
                        <img src="${getCachedImageURL('stickers/excel.png')}" style="max-width: 28px; max-height: 28px; width: auto; height: auto; pointer-events: none;" alt="excel">
                    </button>
                    <input type="file" id="importExcelInput" accept=".csv,.xlsx,.xls" style="display: none;">
                    <button id="importExcelBtn" 
                            style="background: transparent; border: none; padding: 6px; border-radius: 4px; cursor: pointer; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; transition: all 0.2s ease;" 
                            title="Import Excel/CSV">
                        <img src="${getCachedImageURL('stickers/import.png')}" style="max-width: 28px; max-height: 28px; width: auto; height: auto; pointer-events: none;" alt="import" onerror="this.style.display='none'; this.parentNode.innerHTML='📥';">
                    </button>
                    <button id="flashcardBtn" 
                            style="background: transparent; border: none; padding: 6px; border-radius: 4px; cursor: pointer; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; transition: all 0.2s ease;" 
                            title="Flashcards">
                        <img src="${getCachedImageURL('stickers/card.png')}" style="max-width: 28px; max-height: 28px; width: auto; height: auto; pointer-events: none;" alt="card">
                    </button>
                    <button id="resizeSmallBtn" style="
                        background: rgba(255, 255, 255, 0.1);
                        border: 1px solid rgba(255, 255, 255, 0.3);
                        color: white;
                        width: 32px;
                        height: 32px;
                        border-radius: 4px;
                        cursor: pointer;
                        font-size: 14px;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        transition: all 0.2s ease;
                    " title="Kích thước nhỏ (600x450)">📱</button>
                    <button id="resizeMediumBtn" style="
                        background: rgba(255, 255, 255, 0.1);
                        border: 1px solid rgba(255, 255, 255, 0.3);
                        color: white;
                        width: 32px;
                        height: 32px;
                        border-radius: 4px;
                        cursor: pointer;
                        font-size: 14px;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        transition: all 0.2s ease;
                    " title="Kích thước vừa (900x675)">💻</button>
                    <button id="resizeLargeBtn" style="
                        background: rgba(255, 255, 255, 0.1);
                        border: 1px solid rgba(255, 255, 255, 0.3);
                        color: white;
                        width: 32px;
                        height: 32px;
                        border-radius: 4px;
                        cursor: pointer;
                        font-size: 14px;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        transition: all 0.2s ease;
                    " title="Kích thước lớn (1200x900)">🖥️</button>
                </div>
                <div style="display: flex; gap: 10px;">
                    <button id="resetBtn" 
                            style="background: transparent; border: none; padding: 6px; border-radius: 4px; cursor: pointer; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; transition: all 0.2s ease;" 
                            title="Reset Table">
                        <img src="${getCachedImageURL('stickers/reset.png')}" style="max-width: 28px; max-height: 28px; width: auto; height: auto; pointer-events: none;" alt="reset">
                    </button>
                    <button id="clearCacheBtn" 
                            style="background: transparent; border: none; padding: 6px 8px; border-radius: 4px; cursor: pointer; display: flex; align-items: center; justify-content: center; height: 32px; min-width: 48px; transition: all 0.2s ease;" 
                            title="Clear Cache">
                        <img src="${getCachedImageURL('stickers/game clear.png')}" style="height: 28px; width: auto; pointer-events: none;" alt="clear">
                    </button>
                </div>
            </div>
        </div>
        
        <!-- TV Frame overlay (top layer) -->
        <div style="
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background-image: url('${getCachedImageURL('stickers/screen.png')}');
            background-size: 100% 100%;
            background-repeat: no-repeat;
            background-position: center;
            pointer-events: none;
            z-index: 3;
        "></div>
        
        <!-- Resize handles -->
        <div id="resizeHandleRight" style="
            position: absolute;
            top: 0;
            right: 0;
            width: 10px;
            height: 100%;
            cursor: e-resize;
            background: transparent;
            z-index: 4;
        "></div>
        
        <div id="resizeHandleBottom" style="
            position: absolute;
            bottom: 0;
            left: 0;
            width: 100%;
            height: 10px;
            cursor: s-resize;
            background: transparent;
            z-index: 4;
        "></div>
        
        <div id="resizeHandleCorner" style="
            position: absolute;
            bottom: 0;
            right: 0;
            width: 15px;
            height: 15px;
            cursor: se-resize;
            background: transparent;
            z-index: 4;
        "></div>
    `;
    
    document.body.appendChild(noteSheet);
    
    // Fix button images in the note sheet
    fixButtonImages(noteSheet);
    
    // Add drag functionality
    makeDraggable(noteSheet);
    
    // Add resize functionality
    makeResizable(noteSheet);
    
    // Add event listener for the close button
    const closeBtn = noteSheet.querySelector('#closeNoteBtn');
    if (closeBtn) {
        closeBtn.addEventListener('click', closeNoteSheet);
        // Update close button image
        const closeImg = closeBtn.querySelector('img');
        if (closeImg) {
            closeImg.src = getCachedImageURL('stickers/close.png');
        }
    }
    
    return noteSheet;
}

async function openNoteSheet() {
    let noteSheet = document.getElementById('noteSheet');
    if (!noteSheet) {
        noteSheet = createNoteSheet();
    }
    
    // Show immediately for better UX
    noteSheet.style.display = 'block';
    
    // Fast render using cached data
    await fastRenderNoteTable();
    
    // Add event listener for the "Add New Row" button
    const addRowBtn = document.getElementById('addRowBtn');
    if (addRowBtn) {
        addRowBtn.onclick = async () => {
            const newNote = await addVocabularyNote('', '', '');
            await addRowToTableDOM(newNote);
        };
    }
    
    // Add event listener for close button
    const closeBtn = document.getElementById('closeNoteBtn');
    if (closeBtn) {
        closeBtn.addEventListener('click', closeNoteSheet);
    }
    
    // Add event listener for reset button
    const resetBtn = document.getElementById('resetBtn');
    if (resetBtn) {
        resetBtn.addEventListener('click', async () => {
            if (confirm('Bạn có chắc muốn xóa toàn bộ dữ liệu từ vựng?')) {
                await resetAllNotes();
                await fastRenderNoteTable();
            }
        });
    }
    
    // Add event listener for add column button
    const addColumnBtn = document.getElementById('addColumnBtn');
    if (addColumnBtn) {
        addColumnBtn.addEventListener('click', async () => {
            await addColumn();
            await fastRenderNoteTable(); // Use fast render instead of full render
        });
    }
    
    // Add event listeners for import/export cache buttons
    const importCacheBtn = document.getElementById('importCacheBtn');
    if (importCacheBtn) {
        importCacheBtn.addEventListener('click', importCache);
    }
    
    const exportCacheBtn = document.getElementById('exportCacheBtn');
    if (exportCacheBtn) {
        exportCacheBtn.addEventListener('click', exportCache);
    }
    
    // Add event listener for export Excel button
    const exportExcelBtn = document.getElementById('exportExcelBtn');
    if (exportExcelBtn) {
        exportExcelBtn.addEventListener('click', exportToExcel);
    }
    
    // Add event listener for import Excel button
    const importExcelBtn = document.getElementById('importExcelBtn');
    const importExcelInput = document.getElementById('importExcelInput');
    if (importExcelBtn && importExcelInput) {
        importExcelBtn.addEventListener('click', () => {
            importExcelInput.click();
        });
        importExcelInput.addEventListener('change', handleImportExcel);
    }
    
    // Add event listener for flashcard button
    const flashcardBtn = document.getElementById('flashcardBtn');
    if (flashcardBtn) {
        flashcardBtn.addEventListener('click', openFlashcard);
    }
    
    // Add event listener for clear cache button
    const clearCacheBtn = document.getElementById('clearCacheBtn');
    if (clearCacheBtn) {
        clearCacheBtn.addEventListener('click', async () => {
            if (confirm('Bạn có chắc muốn xóa toàn bộ cache (cột và dữ liệu)?')) {
                localStorage.removeItem('vocabularyColumns');
                // Clear IndexedDB vocabulary data
                await window.saveVocabularyNotesToDB([]);
                location.reload();
            }
        });
    }
    
    // Add event listeners for resize buttons
    const resizeSmallBtn = document.getElementById('resizeSmallBtn');
    const resizeMediumBtn = document.getElementById('resizeMediumBtn');
    const resizeLargeBtn = document.getElementById('resizeLargeBtn');
    
    if (resizeSmallBtn) {
        resizeSmallBtn.addEventListener('click', () => resizeVocabularyTable('600px', '450px'));
    }
    if (resizeMediumBtn) {
        resizeMediumBtn.addEventListener('click', () => resizeVocabularyTable('900px', '675px'));
    }
    if (resizeLargeBtn) {
        resizeLargeBtn.addEventListener('click', () => resizeVocabularyTable('1200px', '900px'));
    }
    
    // Update resize button states based on current table size
    const currentPosition = loadNoteSheetPosition();
    const currentWidth = currentPosition.width || '900px';
    const currentHeight = currentPosition.height || '675px';
    updateResizeButtonStates(currentWidth, currentHeight);
    
    // Add hover effects to vocabulary table image buttons
    const imageButtons = [
        document.getElementById('addRowBtn'),
        document.getElementById('exportExcelBtn'),
        document.getElementById('importExcelBtn'),
        document.getElementById('flashcardBtn'),
        document.getElementById('resetBtn'),
        document.getElementById('clearCacheBtn')
    ].filter(btn => btn);
    
    imageButtons.forEach(button => {
        button.addEventListener('mouseenter', function() {
            this.style.background = 'rgba(255, 255, 255, 0.1)';
            this.style.transform = 'scale(1.1)';
            const img = this.querySelector('img');
            if (img) img.style.opacity = '0.8';
        });
        
        button.addEventListener('mouseleave', function() {
            this.style.background = 'transparent';
            this.style.transform = 'scale(1)';
            const img = this.querySelector('img');
            if (img) img.style.opacity = '1';
        });
        
        button.addEventListener('click', function() {
            this.style.transform = 'scale(0.95)';
            setTimeout(() => {
                this.style.transform = 'scale(1.1)';
            }, 150);
        });
    });
}

function closeNoteSheet() {
    const noteSheet = document.getElementById('noteSheet');
    if (noteSheet) {
        noteSheet.style.display = 'none';
    }
}

// Import vocabulary notes from Excel/CSV
async function handleImportExcel(event) {
    try {
        const file = event.target.files[0];
        if (!file) return;
        
        console.log('Starting Excel/CSV import...', file.name);
        
        const fileExtension = file.name.toLowerCase().split('.').pop();
        
        if (fileExtension === 'csv') {
            await importFromCSV(file);
        } else if (fileExtension === 'xlsx' || fileExtension === 'xls') {
            alert('Tính năng import Excel (.xlsx, .xls) sẽ được thêm trong phiên bản sau. Hiện tại chỉ hỗ trợ file CSV.');
            return;
        } else {
            alert('Chỉ hỗ trợ file CSV hoặc Excel (.csv, .xlsx, .xls)');
            return;
        }
        
        // Clear the input value to allow importing the same file again
        event.target.value = '';
        
    } catch (error) {
        console.error('Import error:', error);
        alert('Có lỗi khi import file: ' + String(error.message || error));
    }
}

// Import data from CSV file
async function importFromCSV(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        
        reader.onload = async function(e) {
            try {
                const csvContent = e.target.result;
                
                // Parse CSV content
                const lines = csvContent.split('\n').map(line => line.trim()).filter(line => line);
                if (lines.length < 2) {
                    throw new Error('File CSV phải có ít nhất 2 dòng (header + data)');
                }
                
                // Parse header row
                const headers = parseCSVLine(lines[0]);
                console.log('CSV Headers:', headers);
                
                // Always replace the entire table structure as requested
                const shouldReplace = confirm('Import Excel sẽ thay thế toàn bộ cấu trúc bảng hiện tại?\n\nChọn "OK" để tiếp tục\nChọn "Cancel" để hủy');
                if (!shouldReplace) {
                    resolve();
                    return;
                }
                
                // Parse data rows
                const newNotes = [];
                for (let i = 1; i < lines.length; i++) {
                    try {
                        const values = parseCSVLine(lines[i]);
                        if (values.length === 0) continue; // Skip empty lines
                        
                        const note = {};
                        headers.forEach((header, index) => {
                            if (values[index] !== undefined) {
                                // Special handling for audio column with timestamp data
                                if (header.toLowerCase() === 'audio' && values[index]) {
                                    const cellValue = values[index].trim();
                                    let audioData = null;
                                    
                                    // Try to parse as JSON first (for existing exported data)
                                    try {
                                        const jsonData = JSON.parse(cellValue);
                                        if (jsonData.start !== undefined && jsonData.end !== undefined && jsonData.url) {
                                            audioData = {
                                                start: parseFloat(jsonData.start),
                                                end: parseFloat(jsonData.end),
                                                url: jsonData.url
                                            };
                                            console.log('Parsed JSON audio data:', audioData);
                                        }
                                    } catch (e) {
                                        // Not JSON, try text formats
                                        
                                        // Format 1: "start:end + url" or "start-end + url"
                                        const timestampUrlMatch = cellValue.match(/(\d+(?:\.\d+)?)[:\-](\d+(?:\.\d+)?)\s*\+\s*(.+)/);
                                        // Format 2: "start:end,url" or "start-end,url"  
                                        const timestampUrlMatch2 = cellValue.match(/(\d+(?:\.\d+)?)[:\-](\d+(?:\.\d+)?)\s*,\s*(.+)/);
                                        // Format 3: Just timestamp "start:end" or "start-end"
                                        const timestampOnlyMatch = cellValue.match(/^(\d+(?:\.\d+)?)[:\-](\d+(?:\.\d+)?)$/);
                                        
                                        if (timestampUrlMatch) {
                                            // Format with timestamp + URL
                                            audioData = {
                                                start: parseFloat(timestampUrlMatch[1]),
                                                end: parseFloat(timestampUrlMatch[2]),
                                                url: timestampUrlMatch[3].trim()
                                            };
                                        } else if (timestampUrlMatch2) {
                                            // Format with timestamp, URL (comma separated)
                                            audioData = {
                                                start: parseFloat(timestampUrlMatch2[1]),
                                                end: parseFloat(timestampUrlMatch2[2]),
                                                url: timestampUrlMatch2[3].trim()
                                            };
                                        } else if (timestampOnlyMatch) {
                                            // Just timestamp, use current page URL
                                            audioData = {
                                                start: parseFloat(timestampOnlyMatch[1]),
                                                end: parseFloat(timestampOnlyMatch[2]),
                                                url: window.location.href.split('?')[0] // Use base URL without parameters
                                            };
                                        }
                                        
                                        if (audioData) {
                                            console.log('Parsed text audio data:', audioData);
                                        }
                                    }
                                    
                                    if (audioData) {
                                        // Store formatted display value for the cell (timestamp + url info)
                                        const displayValue = `${audioData.start.toFixed(1)}s-${audioData.end.toFixed(1)}s`;
                                        const urlInfo = audioData.url.length > 30 ? audioData.url.substring(0, 27) + '...' : audioData.url;
                                        note[header] = `${displayValue} | ${urlInfo}`;
                                        
                                        // Store the actual audio data for playback functionality
                                        note._audioData = audioData;
                                        
                                        console.log('Final parsed audio data for import:', audioData);
                                    } else {
                                        note[header] = values[index];
                                    }
                                } else {
                                    note[header] = values[index];
                                }
                            }
                        });
                        
                        // Generate unique ID
                        note.id = Date.now() + Math.random() + i;
                        newNotes.push(note);
                    } catch (lineError) {
                        console.warn(`Lỗi dòng ${i + 1}:`, lineError);
                    }
                }
                
                if (newNotes.length === 0) {
                    throw new Error('Không có dữ liệu hợp lệ để import');
                }
                
                // Create new column configuration based on Excel headers
                // Always include STT (số thứ tự) as first column and Delete as last column
                const newColumns = [];
                
                // Add STT column (always first)
                newColumns.push({
                    id: 'stt',
                    name: 'STT',
                    type: 'number'
                });
                
                // Add columns from Excel headers
                headers.forEach(header => {
                    if (header.toLowerCase() !== 'stt') { // Skip if Excel already has STT
                        const columnType = header.toLowerCase() === 'audio' ? 'audio' : 'text';
                        newColumns.push({
                            id: header,
                            name: header,
                            type: columnType
                        });
                    }
                });
                
                // Add delete column (always last)
                newColumns.push({
                    id: 'delete',
                    name: 'Xóa',
                    type: 'delete'
                });
                
                // Add STT numbers to notes
                newNotes.forEach((note, index) => {
                    note.stt = index + 1;
                });
                
                // Clear current data first
                await resetAllNotes();
                
                // Save column configuration first
                saveColumnConfig(newColumns);
                
                // Process audio data separately and save all notes at once
                let audioSavedCount = 0;
                const audioDataMap = new Map();
                
                // Extract audio data and assign to separate storage
                for (const noteData of newNotes) {
                    if (noteData._audioData) {
                        audioDataMap.set(noteData.id, noteData._audioData);
                        console.log('Extracted audio data for note:', noteData.id, noteData._audioData);
                        delete noteData._audioData; // Remove from note data to avoid conflicts
                    }
                }
                
                // Save all notes at once
                await saveVocabularyNotes(newNotes);
                
                // Save audio data with correct IDs
                for (const [noteId, audioData] of audioDataMap) {
                    try {
                        await saveAudioData(noteId, audioData);
                        audioSavedCount++;
                        console.log('Saved audio data for note ID:', noteId, audioData);
                    } catch (error) {
                        console.warn('Failed to save audio data for note:', noteId, error);
                    }
                }
                
                // Refresh the table
                await fastRenderNoteTable();
                
                // Update all audio buttons to reflect saved data
                setTimeout(async () => {
                    console.log('Starting audio button updates for', audioDataMap.size, 'notes');
                    
                    // First, update buttons for notes with audio data
                    for (const noteId of audioDataMap.keys()) {
                        await updateAudioButtonForNote(noteId);
                        console.log('Updated audio button for note:', noteId);
                    }
                    
                    // Then force refresh all audio buttons to ensure proper state
                    await updateAllAudioButtons();
                    console.log('Completed all audio button updates');
                    
                    // Also update video buttons
                    if (typeof updateAllVideoButtons === 'function') {
                        await updateAllVideoButtons();
                        console.log('Completed all video button updates');
                    }
                }, 800);
                
                console.log('Import completed successfully');
                const audioMessage = audioSavedCount > 0 ? `\n- Đã lưu ${audioSavedCount} audio timestamp` : '';
                
                // Reset vocabulary counter since data was imported (not manually added)
                resetVocabularyCounter();
                
                // Additional delay to ensure all audio buttons are properly updated
                setTimeout(() => {
                    alert(`Import thành công!\n\nĐã thay thế toàn bộ bảng với:\n- Đã import ${newNotes.length} dòng dữ liệu\n- ${headers.length} cột từ Excel\n- Cột STT và Xóa được thêm tự động${audioMessage}\n\n⚠️ Lưu ý: Nếu nút audio chưa cập nhật, hãy click vào bất kỳ ô nào để refresh.`);
                }, 1500);
                
                resolve();
                
            } catch (error) {
                reject(error);
            }
        };
        
        reader.onerror = function() {
            reject(new Error('Không thể đọc file'));
        };
        
        reader.readAsText(file, 'utf-8');
    });
}

// Parse a single CSV line (handles quotes and commas)
function parseCSVLine(line) {
    const result = [];
    let current = '';
    let inQuotes = false;
    let i = 0;
    
    while (i < line.length) {
        const char = line[i];
        
        if (char === '"') {
            if (inQuotes && line[i + 1] === '"') {
                // Escaped quote
                current += '"';
                i += 2;
            } else {
                // Toggle quote state
                inQuotes = !inQuotes;
                i++;
            }
        } else if (char === ',' && !inQuotes) {
            // End of field
            result.push(current.trim());
            current = '';
            i++;
        } else {
            // Regular character
            current += char;
            i++;
        }
    }
    
    // Add the last field
    result.push(current.trim());
    
    return result;
}

// Export vocabulary notes to Excel
async function exportToExcel() {
    try {
        console.log('Starting Excel export...');
        
        // Get data from IndexedDB
        const notes = await loadVocabularyNotes();
        const columns = loadColumnConfig();
        
        console.log('Data loaded:', { notesCount: notes?.length, columnsCount: columns?.length });
        
        if (!notes || !Array.isArray(notes) || notes.length === 0) {
            alert('Không có dữ liệu để xuất!');
            return;
        }
        
        if (!columns || !Array.isArray(columns) || columns.length === 0) {
            alert('Không có cấu hình cột!');
            return;
        }
        
        // Create CSV data (simple fallback)
        let csvContent = '';
        
        // Add header row
        const headers = columns.map(col => col.name || col.id).join(',');
        csvContent += headers + '\n';
        
        // Add data rows
        for (const note of notes) {
            const row = await Promise.all(columns.map(async col => {
                let value = note[col.id] || '';
                
                // Special handling for audio column - export timestamp + URL format
                if (col.id === 'audio' || col.type === 'audio') {
                    try {
                        const audioData = await getAudioData(note.id);
                        if (audioData && audioData.start !== undefined && audioData.end !== undefined) {
                            // Export in format: start:end + url
                            value = `${audioData.start.toFixed(1)}:${audioData.end.toFixed(1)} + ${audioData.url}`;
                        } else {
                            value = ''; // No audio data
                        }
                    } catch (e) {
                        console.warn('Error getting audio data for export:', e);
                        value = ''; // Fallback to empty
                    }
                } else if (col.id === 'video' || col.type === 'video') {
                    // Special handling for video column - indicate if video exists
                    try {
                        const videoData = await getVideoData(note.id);
                        if (videoData && videoData.blob) {
                            // Export in format: video_available + timestamp + url
                            value = `video_saved_${videoData.timestamp || Date.now()} + ${videoData.url || window.location.href}`;
                        } else {
                            value = ''; // No video data
                        }
                    } catch (e) {
                        console.warn('Error getting video data for export:', e);
                        value = ''; // Fallback to empty
                    }
                } else {
                    // Clean up HTML and special characters for regular columns
                    value = String(value).replace(/<[^>]*>/g, '').replace(/"/g, '""');
                }
                
                // Wrap in quotes if contains comma or newline
                if (value.includes(',') || value.includes('\n')) {
                    value = `"${value}"`;
                }
                return value;
            }));
            csvContent += row.join(',') + '\n';
        }
        
        // Create and download file
        const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        
        link.href = url;
        link.download = `vocabulary_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        
        // Reset vocabulary counter since user performed manual export
        resetVocabularyCounter();
        
        console.log('Excel export completed successfully');
        alert('Đã xuất file thành công!');
        
    } catch (error) {
        console.error('Export error:', error);
        alert('Có lỗi khi xuất file: ' + String(error.message || error));
    }
}

// Add drag and drop functionality for column reordering
function addColumnDragAndDrop() {
    let draggedElement = null;
    let draggedIndex = null;
    
    const columnItems = document.querySelectorAll('.column-item');
    
    columnItems.forEach((item, index) => {
        item.addEventListener('dragstart', (e) => {
            draggedElement = item;
            draggedIndex = index;
            item.style.opacity = '0.5';
            e.dataTransfer.effectAllowed = 'move';
        });
        
        item.addEventListener('dragend', (e) => {
            item.style.opacity = '1';
            draggedElement = null;
            draggedIndex = null;
        });
        
        item.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            item.style.background = '#555';
        });
        
        item.addEventListener('dragleave', (e) => {
            item.style.background = '#333';
        });
        
        item.addEventListener('drop', (e) => {
            e.preventDefault();
            item.style.background = '#333';
            
            if (draggedElement && draggedElement !== item) {
                const dropIndex = Array.from(columnItems).indexOf(item);
                reorderColumns(draggedIndex, dropIndex);
            }
        });
    });
}

// Reorder columns function
function reorderColumns(fromIndex, toIndex) {
    const columns = loadColumnConfig();
    const [movedColumn] = columns.splice(fromIndex, 1);
    columns.splice(toIndex, 0, movedColumn);
    
    saveColumnConfig(columns);
    renderColumnConfig();
    renderNoteTable();
}

// Make note sheet draggable
function makeDraggable(noteSheet) {
    const header = noteSheet.querySelector('#noteSheetHeader');
    let isDragging = false;
    let startX, startY, initialX, initialY;
    
    // Add global protection against dragging when interacting with input elements
    noteSheet.addEventListener('mousedown', (e) => {
        // Prevent drag functionality when clicking on input elements anywhere in noteSheet
        if (e.target.tagName === 'TEXTAREA' || 
            e.target.tagName === 'BUTTON' ||
            e.target.tagName === 'INPUT' ||
            e.target.contentEditable === 'true' ||
            e.target.closest('textarea') ||
            e.target.closest('button') ||
            e.target.closest('input') ||
            e.target.closest('#noteTable') ||
            e.target.hasAttribute('data-note-id') ||
            e.target.closest('[data-note-id]')) {
            e.stopPropagation(); // Stop event from bubbling to prevent any drag interference
            return;
        }
    });
    
    header.addEventListener('mousedown', (e) => {
        // Don't drag if clicking on interactive elements (textarea, buttons, etc.)
        if (e.target.tagName === 'TEXTAREA' || 
            e.target.tagName === 'BUTTON' ||
            e.target.tagName === 'INPUT' ||
            e.target.contentEditable === 'true' ||
            e.target.closest('textarea') ||
            e.target.closest('button') ||
            e.target.closest('input') ||
            e.target.closest('#noteTable') ||
            e.target.hasAttribute('data-note-id')) {
            return; // Don't start dragging
        }
        
        isDragging = true;
        
        // Get current position
        const rect = noteSheet.getBoundingClientRect();
        startX = e.clientX;
        startY = e.clientY;
        initialX = rect.left;
        initialY = rect.top;
        
        // Remove transform to switch to absolute positioning
        noteSheet.style.transform = 'none';
        noteSheet.style.left = initialX + 'px';
        noteSheet.style.top = initialY + 'px';
        
        // Add dragging class for visual feedback
        noteSheet.style.cursor = 'grabbing';
        header.style.cursor = 'grabbing';
        
        e.preventDefault();
    });
    
    document.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        
        const deltaX = e.clientX - startX;
        const deltaY = e.clientY - startY;
        
        let newX = initialX + deltaX;
        let newY = initialY + deltaY;
        
        // Boundary checking to keep noteSheet on screen
        const maxX = window.innerWidth - noteSheet.offsetWidth;
        const maxY = window.innerHeight - noteSheet.offsetHeight;
        
        newX = Math.max(0, Math.min(newX, maxX));
        newY = Math.max(0, Math.min(newY, maxY));
        
        noteSheet.style.left = newX + 'px';
        noteSheet.style.top = newY + 'px';
        
        e.preventDefault();
    });
    
    document.addEventListener('mouseup', () => {
        if (isDragging) {
            isDragging = false;
            
            // Reset cursor
            noteSheet.style.cursor = 'default';
            header.style.cursor = 'move';
            
            // Save the new position
            const position = {
                top: noteSheet.style.top,
                left: noteSheet.style.left,
                transform: 'none'
            };
            saveNoteSheetPosition(position);
        }
    });
}

// Make note sheet resizable
function makeResizable(noteSheet) {
    const rightHandle = noteSheet.querySelector('#resizeHandleRight');
    const bottomHandle = noteSheet.querySelector('#resizeHandleBottom');
    const cornerHandle = noteSheet.querySelector('#resizeHandleCorner');
    
    let isResizing = false;
    let resizeType = '';
    let startX, startY, startWidth, startHeight;
    
    function startResize(e, type) {
        isResizing = true;
        resizeType = type;
        
        startX = e.clientX;
        startY = e.clientY;
        startWidth = parseInt(document.defaultView.getComputedStyle(noteSheet).width, 10);
        startHeight = parseInt(document.defaultView.getComputedStyle(noteSheet).height, 10);
        
        document.addEventListener('mousemove', doResize);
        document.addEventListener('mouseup', stopResize);
        
        e.preventDefault();
    }
    
    function doResize(e) {
        if (!isResizing) return;
        
        const deltaX = e.clientX - startX;
        const deltaY = e.clientY - startY;
        
        let newWidth = startWidth;
        let newHeight = startHeight;
        
        if (resizeType === 'right' || resizeType === 'corner') {
            newWidth = Math.max(400, startWidth + deltaX);
        }
        
        if (resizeType === 'bottom' || resizeType === 'corner') {
            newHeight = Math.max(300, startHeight + deltaY);
        }
        
        // Ensure the resized sheet doesn't go off screen
        const maxWidth = window.innerWidth - noteSheet.offsetLeft;
        const maxHeight = window.innerHeight - noteSheet.offsetTop;
        
        newWidth = Math.min(newWidth, maxWidth);
        newHeight = Math.min(newHeight, maxHeight);
        
        noteSheet.style.width = newWidth + 'px';
        noteSheet.style.height = newHeight + 'px';
        
        e.preventDefault();
    }
    
    function stopResize() {
        isResizing = false;
        resizeType = '';
        document.removeEventListener('mousemove', doResize);
        document.removeEventListener('mouseup', stopResize);
        
        // Save the new size
        const position = {
            top: noteSheet.style.top,
            left: noteSheet.style.left,
            width: noteSheet.style.width,
            height: noteSheet.style.height,
            transform: noteSheet.style.transform
        };
        saveNoteSheetPosition(position);
    }
    
    // Add event listeners for resize handles
    rightHandle.addEventListener('mousedown', (e) => startResize(e, 'right'));
    bottomHandle.addEventListener('mousedown', (e) => startResize(e, 'bottom'));
    cornerHandle.addEventListener('mousedown', (e) => startResize(e, 'corner'));
}

// Make functions available globally for HTML onclick handlers
window.updateVocabularyNote = updateVocabularyNote;
window.deleteVocabularyNote = deleteVocabularyNote;
window.resetAllNotes = resetAllNotes;
window.loadColumnConfig = loadColumnConfig;
window.saveColumnConfig = saveColumnConfig;
window.addColumn = addColumn;
window.updateColumnName = updateColumnName;
window.deleteColumn = deleteColumn;
window.renderColumnConfig = renderColumnConfig;
window.copyToClipboard = copyToClipboard;
window.renderNoteTable = renderNoteTable;
window.openNoteSheet = openNoteSheet;
window.closeNoteSheet = closeNoteSheet;
window.exportToExcel = exportToExcel;
window.saveAudioData = saveAudioData;
window.getAudioData = getAudioData;
window.playAudioFromData = playAudioFromData;
window.createAudioButton = createAudioButton;
window.saveAudioFromLoop = saveAudioFromLoop;
window.cleanupAudioHandlers = cleanupAudioHandlers;
window.updateAllAudioButtons = updateAllAudioButtons;
window.updateAllVideoButtons = updateAllVideoButtons;
window.renderFlashcardContent = renderFlashcardContent;
window.exportCache = exportCache;
window.importCache = importCache;

// Global keyboard event handler with custom shortcuts
document.addEventListener('keydown', (e) => {
    // Only handle events when subtitle is active (check if we have subtitle controls)
    const subtitleBox = document.querySelector('[style*="position: fixed"][style*="bottom:"]');
    const flashcardWindow = document.getElementById('flashcardWindow');
    const noteSheet = document.getElementById('noteSheet');
    const shortcutPanel = document.getElementById('customShortcutPanel');
    
    // Debug logging
    if (e.key === 'v' || e.key === ' ' || e.key === 'ArrowLeft') {
        console.log('Keydown debug:', {
            key: e.key,
            subtitleBox: !!subtitleBox,
            flashcardWindow: !!flashcardWindow,
            noteSheet: !!noteSheet,
            shortcutPanel: !!shortcutPanel,
            activeElement: document.activeElement?.tagName
        });
    }
    
    if (!subtitleBox && !flashcardWindow && !noteSheet && !shortcutPanel) return;
    
    // Skip if user is typing in an input field or contenteditable element
    const activeElement = document.activeElement;
    const isInputField = activeElement && (
        activeElement.tagName === 'INPUT' ||
        activeElement.tagName === 'TEXTAREA' ||
        activeElement.contentEditable === 'true' ||
        activeElement.isContentEditable === true ||
        e.target.tagName === 'INPUT' ||
        e.target.tagName === 'TEXTAREA' ||
        e.target.contentEditable === 'true' ||
        e.target.isContentEditable === true
    );
    
    // Special check for note table elements
    const isInNoteTable = activeElement && (
        activeElement.closest('#noteTable') ||
        activeElement.closest('#noteSheet') ||
        activeElement.hasAttribute('data-note-id') ||
        e.target.closest('#noteTable') ||
        e.target.closest('#noteSheet') ||
        e.target.hasAttribute('data-note-id')
    );
    
    if (isInputField || isInNoteTable) {
        console.log('Skipping keydown - in input field or note table');
        return;
    }
    
    // Load custom shortcuts
    const shortcuts = loadCustomShortcuts();
    
    // Get key name for comparison
    let keyName = e.key;
    if (e.key === ' ') keyName = 'Space';
    
    // Handle custom shortcuts - allow shortcuts to work when subtitle controls are available
    // Only skip shortcut panel to avoid conflicts when setting shortcuts
    if (subtitleBox && !shortcutPanel) {
        let handled = false;
        
        // Debug logging for shortcut matching
        if (e.key === 'v' || e.key === ' ' || e.key === 'ArrowLeft') {
            console.log('Checking shortcuts:', {
                keyName: keyName,
                shortcuts: shortcuts,
                subtitleBox: !!subtitleBox,
                shortcutPanel: !!shortcutPanel
            });
        }
        
        // Check each custom shortcut
        Object.entries(shortcuts).forEach(([action, key]) => {
            if (key === keyName) {
                console.log('Shortcut matched:', action, key);
                e.preventDefault();
                e.stopPropagation();
                handled = true;
                
                // Execute the corresponding action
                switch(action) {
                    case 'toggleSubtitle':
                        const toggleBtn = document.getElementById('toggleBtn');
                        if (toggleBtn) toggleBtn.click();
                        break;
                    case 'playPause':
                        const playPauseBtn = document.getElementById('playPause');
                        if (playPauseBtn) playPauseBtn.click();
                        break;
                    case 'prevSubtitle':
                        const prevBtn = document.getElementById('prevBtn');
                        if (prevBtn) prevBtn.click();
                        break;
                    case 'nextSubtitle':
                        const nextBtn = document.getElementById('nextBtn');
                        if (nextBtn) nextBtn.click();
                        break;
                    case 'rewind3s':
                        const rewind3Btn = document.getElementById('rewind3s');
                        if (rewind3Btn) rewind3Btn.click();
                        break;
                    case 'wind3s':
                        const wind3BtnShortcut = document.getElementById('wind3s');
                        if (wind3BtnShortcut) wind3BtnShortcut.click();
                        break;
                    case 'loop':
                        const loopBtn = document.getElementById('loopBtn');
                        if (loopBtn) loopBtn.click();
                        break;
                    case 'copy':
                        const copyBtn = document.getElementById('copyBtn');
                        if (copyBtn) copyBtn.click();
                        break;
                    case 'videoTop':
                        const videoTopBtn = document.getElementById('videoTopBtn');
                        if (videoTopBtn) videoTopBtn.click();
                        break;
                    case 'openNotes':
                        const noteBtn = document.getElementById('noteBtn');
                        if (noteBtn) noteBtn.click();
                        break;
                    case 'openCache':
                        const cacheBtn = document.getElementById('cacheHistoryBtn');
                        if (cacheBtn) cacheBtn.click();
                        break;
                    case 'moveUp':
                        const upBtn = document.getElementById('upBtn');
                        if (upBtn) upBtn.click();
                        break;
                    case 'moveDown':
                        const downBtn = document.getElementById('downBtn');
                        if (downBtn) downBtn.click();
                        break;
                    case 'toggleSettings':
                        const settingsBtn = document.getElementById('toggleSettings');
                        if (settingsBtn) settingsBtn.click();
                        break;
                    case 'copyRuby':
                        const copyRubyBtn = document.getElementById('copyRubyBtn');
                        if (copyRubyBtn) copyRubyBtn.click();
                        break;
                    case 'copyAll':
                        const copyAllBtn = document.getElementById('copyAllBtn');
                        if (copyAllBtn) copyAllBtn.click();
                        break;
                    case 'record':
                        const recordBtn = document.getElementById('recordBtn');
                        if (recordBtn) recordBtn.click();
                        break;
                    case 'bookmark': {
                        // Nhấn phím tắt 1 lần: lưu phụ đề hiện tại giống hành vi nút bookmark khi click đơn
                        const bookmarkBtn = document.getElementById('bookmarkBtn');
                        if (bookmarkBtn) {
                            bookmarkBtn.click();
                        } else {
                            // Fallback nếu nút chưa sẵn sàng: lưu trực tiếp
                            const video = window.cheemsubVideoElement || document.querySelector('video');
                            if (window.currentActiveSubtitle && video) {
                                const preset = typeof loadPreset === 'function' ? loadPreset() : {};
                                const currentTime = video.currentTime;
                                const currentOffset = preset.timeOffset || 0;
                                saveCurrentSubtitleBookmark(window.currentActiveSubtitle.text, currentTime, currentOffset);
                            } else {
                                showBookmarkNotification('Không có phụ đề đang phát để lưu bookmark');
                            }
                        }
                        break;
                    }
                }
            }
        });
        
        if (handled) return;
    }
    
    // Arrow key navigation for flashcards - skip if in input field
    if (flashcardWindow && flashcardWindow.style.display !== 'none') {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            e.stopPropagation();
            
            if (e.key === 'ArrowLeft') {
                const prevBtn = document.getElementById('prevFlashcard');
                if (prevBtn && !prevBtn.disabled) {
                    prevBtn.click();
                }
            } else if (e.key === 'ArrowRight') {
                const nextBtn = document.getElementById('nextFlashcard');
                if (nextBtn && !nextBtn.disabled) {
                    nextBtn.click();
                }
            }
        }
        
        // Block comma and period keys completely in flashcard mode to prevent navigation
        if (e.key === ',' || e.key === '.') {
            e.preventDefault();
            e.stopPropagation();
        }
    }
    
    // ESC to close windows
    if (e.key === 'Escape') {
        if (shortcutPanel) {
            closeCustomShortcutPanel();
        } else if (flashcardWindow && flashcardWindow.style.display !== 'none') {
            document.getElementById('closeFlashcard').click();
        } else if (noteSheet && noteSheet.style.display !== 'none') {
            closeNoteSheet();
        }
    }
}, true); // Use capture phase to ensure we catch events early

// Cache History Management - Using Chrome Extension Storage for cross-site sync
async function saveCacheVersion() {
    const vocabularyNotes = loadVocabularyNotes();
    const vocabularyColumns = loadColumnConfig();
    const timestamp = new Date().toISOString();
    const versionData = {
        id: Date.now().toString(),
        timestamp: timestamp,
        dateString: new Date().toLocaleString('vi-VN'),
        data: vocabularyNotes,
        columns: vocabularyColumns,
        noteCount: vocabularyNotes.length,
        columnCount: vocabularyColumns.length
    };
    
    try {
        // Check if Chrome extension APIs are available
        if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
            console.warn('Chrome storage API not available, using localStorage fallback');
            // Use localStorage fallback
            let cacheHistory = JSON.parse(localStorage.getItem('cheemsubs_cache_history') || '[]');
            cacheHistory.unshift(versionData);
            if (cacheHistory.length > 20) {
                cacheHistory = cacheHistory.slice(0, 20);
            }
            localStorage.setItem('cheemsubs_cache_history', JSON.stringify(cacheHistory));
            return versionData;
        }
        
        // Get existing cache history from Chrome storage with robust error handling
        return new Promise((resolve, reject) => {
            chrome.storage.local.get(['cheemsubs_cache_history'], (result) => {
                if (chrome.runtime.lastError) {
                    console.warn('Chrome storage error:', chrome.runtime.lastError);
                    // Fallback to localStorage
                    let cacheHistory = JSON.parse(localStorage.getItem('cheemsubs_cache_history') || '[]');
                    cacheHistory.unshift(versionData);
                    if (cacheHistory.length > 20) {
                        cacheHistory = cacheHistory.slice(0, 20);
                    }
                    localStorage.setItem('cheemsubs_cache_history', JSON.stringify(cacheHistory));
                    resolve(versionData);
                } else {
                    let cacheHistory = result.cheemsubs_cache_history || [];
                    cacheHistory.unshift(versionData); // Add to beginning
                    
                    // Keep only last 20 versions
                    if (cacheHistory.length > 20) {
                        cacheHistory = cacheHistory.slice(0, 20);
                    }
                    
                    // Save back to Chrome storage
                    chrome.storage.local.set({ cheemsubs_cache_history: cacheHistory }, () => {
                        if (chrome.runtime.lastError) {
                            console.warn('Chrome storage set error:', chrome.runtime.lastError);
                            // Fallback to localStorage
                            localStorage.setItem('cheemsubs_cache_history', JSON.stringify(cacheHistory));
                        }
                        resolve(versionData);
                    });
                }
            });
        });
    } catch (error) {
        console.error('Error saving cache version:', error);
        // Fallback to localStorage if Chrome storage fails
        let cacheHistory = JSON.parse(localStorage.getItem('cheemsubs_cache_history') || '[]');
        cacheHistory.unshift(versionData);
        if (cacheHistory.length > 20) {
            cacheHistory = cacheHistory.slice(0, 20);
        }
        localStorage.setItem('cheemsubs_cache_history', JSON.stringify(cacheHistory));
        return versionData;
    }
}

async function loadCacheHistory() {
    try {
        // Check if Chrome extension APIs are available
        if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
            console.warn('Chrome storage API not available, using localStorage fallback');
            return JSON.parse(localStorage.getItem('cheemsubs_cache_history') || '[]');
        }
        
        // Try to get from Chrome storage first with more robust error handling
        return new Promise((resolve) => {
            chrome.storage.local.get(['cheemsubs_cache_history'], (result) => {
                if (chrome.runtime.lastError) {
                    console.warn('Chrome storage error:', chrome.runtime.lastError);
                    // Fallback to localStorage
                    resolve(JSON.parse(localStorage.getItem('cheemsubs_cache_history') || '[]'));
                } else {
                    resolve(result.cheemsubs_cache_history || []);
                }
            });
        });
    } catch (error) {
        console.error('Error loading cache history:', error);
        // Fallback to localStorage if Chrome storage fails
        return JSON.parse(localStorage.getItem('cheemsubs_cache_history') || '[]');
    }
}

async function loadRealTimeVocab() {
    try {
        if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
            return [];
        }
        
        return new Promise((resolve) => {
            chrome.storage.local.get(['cheemsubs_current_vocab'], (result) => {
                if (chrome.runtime.lastError) {
                    console.warn('Chrome storage error loading real-time vocab:', chrome.runtime.lastError);
                    resolve([]);
                } else {
                    const cached = result.cheemsubs_current_vocab;
                    if (!cached) {
                        resolve([]);
                    } else if (Array.isArray(cached)) {
                        // Old format: direct array
                        console.log('[RealTime] Loading legacy format vocab cache:', cached.length, 'notes');
                        resolve(cached);
                    } else if (cached.notes && Array.isArray(cached.notes)) {
                        // New format: object with notes and columns
                        console.log('[RealTime] Loading real-time vocab cache:', cached.notes.length, 'notes,', (cached.columns ? cached.columns.length : 0), 'columns');
                        resolve(cached.notes);
                    } else {
                        console.log('[RealTime] No valid vocab in real-time cache, using localStorage fallback');
                        resolve(loadVocabularyNotes());
                    }
                }
            });
        });
    } catch (error) {
        console.error('Error loading real-time vocab:', error);
        return loadVocabularyNotes(); // Fallback về localStorage
    }
}

async function loadRealTimeColumns() {
    try {
        if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
            return loadColumnConfig();
        }
        
        return new Promise((resolve) => {
            chrome.storage.local.get(['cheemsubs_current_vocab'], (result) => {
                if (chrome.runtime.lastError) {
                    console.warn('Chrome storage error loading real-time columns:', chrome.runtime.lastError);
                    resolve(loadColumnConfig());
                } else {
                    const cached = result.cheemsubs_current_vocab;
                    if (!cached) {
                        resolve(loadColumnConfig());
                    } else if (cached.columns && Array.isArray(cached.columns)) {
                        // New format: object with notes and columns
                        console.log('[RealTime] Loading real-time column config:', cached.columns.length, 'columns');
                        resolve(cached.columns);
                    } else {
                        console.log('[RealTime] No valid columns in real-time cache, using localStorage fallback');
                        resolve(loadColumnConfig());
                    }
                }
            });
        });
    } catch (error) {
        console.error('Error loading real-time columns:', error);
        return loadColumnConfig(); // Fallback về localStorage
    }
}

async function openCacheHistoryPanel() {
    // Remove existing panel if it exists
    const existingPanel = document.getElementById('cacheHistoryPanel');
    if (existingPanel) {
        document.body.removeChild(existingPanel);
        return;
    }
    
    const panel = document.createElement('div');
    panel.id = 'cacheHistoryPanel';
    panel.style.cssText = `
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        width: 500px;
        max-height: 600px;
        background: rgba(0, 0, 0, 0.95);
        border: 2px solid #4caf50;
        border-radius: 12px;
        z-index: 1000000002;
        color: white;
        font-family: Arial, sans-serif;
        overflow: hidden;
        box-shadow: 0 8px 32px rgba(0, 0, 0, 0.6);
    `;
    
    // Load both real-time vocab and version history
    const cacheHistory = await loadCacheHistory();
    const currentVocab = await loadRealTimeVocab();
    const currentColumns = await loadRealTimeColumns();
    const totalVersions = cacheHistory.length + (currentVocab.length > 0 ? 1 : 0);
    
    panel.innerHTML = `
        <div style="
            background: #2e7d32;
            padding: 15px 20px;
            border-bottom: 1px solid #4caf50;
            display: flex;
            justify-content: space-between;
            align-items: center;
        ">
            <div style="display: flex; align-items: center; gap: 10px;">
                <span style="font-size: 16px; font-weight: bold;">📚 Lịch sử Cache</span>
                <span style="font-size: 12px; background: rgba(255,255,255,0.2); padding: 2px 8px; border-radius: 12px;">
                    ${totalVersions} phiên bản
                </span>
            </div>
            <button id="closeCachePanel" style="
                background: transparent;
                border: none;
                color: white;
                width: 32px;
                height: 32px;
                border-radius: 50%;
                cursor: pointer;
                display: flex;
                align-items: center;
                justify-content: center;
                transition: background 0.2s ease;
            " onmouseover="this.style.background='rgba(255,255,255,0.1)'" onmouseout="this.style.background='transparent'">
                <img src="${getCachedImageURL('stickers/close.png')}" style="width: 16px; height: 16px;" alt="close" class="close-icon">
            </button>
        </div>
        
        <div style="
            max-height: 450px;
            overflow-y: auto;
            padding: 15px;
        ">
            ${totalVersions === 0 ? `
                <div style="text-align: center; color: #888; padding: 40px 20px;">
                    <div style="font-size: 48px; margin-bottom: 15px;">📭</div>
                    <div style="font-size: 16px; margin-bottom: 8px;">Chưa có dữ liệu cache</div>
                    <div style="font-size: 12px;">Cache sẽ được lưu tự động khi bạn thêm từ vựng</div>
                </div>
            ` : `
                ${currentVocab.length > 0 ? `
                    <div class="cache-version-item real-time-version" data-version-id="real-time" style="
                        background: rgba(33, 150, 243, 0.2);
                        border: 2px solid #2196f3;
                        border-radius: 8px;
                        padding: 12px;
                        margin-bottom: 15px;
                        cursor: pointer;
                        transition: all 0.2s ease;
                        border-left: 4px solid #2196f3;
                        position: relative;
                    ">
                        <div style="position: absolute; top: -8px; right: 10px; background: #2196f3; color: white; padding: 2px 8px; border-radius: 10px; font-size: 10px; font-weight: bold;">
                            REAL-TIME
                        </div>
                        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;">
                            <div style="flex: 1;">
                                <div style="font-weight: bold; font-size: 14px; margin-bottom: 4px; color: #2196f3;">
                                    📱 Phiên bản hiện tại
                                </div>
                                <div style="font-size: 12px; color: #ccc; margin-bottom: 6px;">
                                    Cập nhật liên tục
                                </div>
                                <div style="font-size: 11px; color: #888;">
                                    ${currentVocab.length} từ vựng | ${currentColumns.length} cột
                                </div>
                            </div>
                        </div>
                    </div>
                ` : ''}
                
                ${cacheHistory.length > 0 ? `
                    <div style="border-bottom: 1px solid #444; margin-bottom: 15px; padding-bottom: 10px; color: #888; font-size: 12px; text-align: center;">
                        📚 Lịch sử phiên bản
                    </div>
                ` : ''}
                
                ${cacheHistory.map((version, index) => `
                    <div class="cache-version-item" data-version-id="${version.id}" style="
                        background: #1a1a1a;
                        border: 1px solid #333;
                        border-radius: 8px;
                        padding: 12px;
                        margin-bottom: 10px;
                        cursor: pointer;
                        transition: all 0.2s ease;
                        border-left: 4px solid #666;
                    ">
                        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;">
                            <div style="flex: 1;">
                                <div style="font-weight: bold; font-size: 14px; margin-bottom: 4px;">
                                    📚 Version ${cacheHistory.length - index}
                                </div>
                                <div style="font-size: 12px; color: #ccc; margin-bottom: 6px;">
                                    ${version.dateString}
                                </div>
                                <div style="font-size: 11px; color: #888;">
                                    ${version.noteCount} từ vựng${version.columnCount ? ` | ${version.columnCount} cột` : ''}
                                </div>
                            </div>
                            <div style="display: flex; gap: 5px; margin-left: 10px;">
                                <button class="cache-load-btn" data-version-id="${version.id}" style="
                                    background: #4caf50;
                                    color: white;
                                    border: none;
                                    padding: 4px 8px;
                                    border-radius: 4px;
                                    cursor: pointer;
                                    font-size: 10px;
                                    font-weight: bold;
                                " title="Load this version">📥</button>
                                <button class="cache-delete-btn" data-version-id="${version.id}" style="
                                    background: #f44336;
                                    color: white;
                                    border: none;
                                    padding: 4px 8px;
                                    border-radius: 4px;
                                    cursor: pointer;
                                    font-size: 10px;
                                    font-weight: bold;
                                " title="Delete this version">🗑️</button>
                            </div>
                        </div>
                        <div style="font-size: 10px; color: #666; font-family: monospace;">
                            ID: ${version.id}
                        </div>
                    </div>
                `).join('')}
            `}
        </div>
        
        <div style="
            background: #333;
            padding: 15px 20px;
            border-top: 1px solid #555;
            display: flex;
            justify-content: flex-end;
            gap: 10px;
        ">
            <button id="importCurrentCache" style="
                background: #2196f3;
                color: white;
                border: none;
                padding: 8px 16px;
                border-radius: 6px;
                cursor: pointer;
                font-size: 12px;
                font-weight: 500;
                display: flex;
                align-items: center;
                gap: 6px;
            ">
                📥 Import (Hiện tại)
            </button>
            <button id="exportSelectedCache" style="
                background: #ff9800;
                color: white;
                border: none;
                padding: 8px 16px;
                border-radius: 6px;
                cursor: pointer;
                font-size: 12px;
                font-weight: 500;
                display: flex;
                align-items: center;
                gap: 6px;
                opacity: 0.5;
            ">
                📤 Export (Chọn)
            </button>
        </div>
    `;
    
    let selectedVersionId = null;
    
    // Add click handlers for cache versions
    panel.querySelectorAll('.cache-version-item').forEach(item => {
        item.addEventListener('click', () => {
            // Remove previous selection
            panel.querySelectorAll('.cache-version-item').forEach(i => {
                if (i === item) {
                    // Selected item styling
                    i.style.background = '#333';
                    i.style.borderColor = '#2196f3';
                } else if (i.dataset.versionId === 'real-time') {
                    // Real-time version default styling
                    i.style.background = 'rgba(33, 150, 243, 0.2)';
                    i.style.borderColor = '#2196f3';
                } else {
                    // Regular cache version default styling
                    i.style.background = '#1a1a1a';
                    i.style.borderColor = '#333';
                }
            });
            
            // Mark as selected
            selectedVersionId = item.dataset.versionId;
            
            // Enable export button
            const exportBtn = document.getElementById('exportSelectedCache');
            if (exportBtn) {
                exportBtn.style.opacity = '1';
                
                // Update button text based on selection
                if (selectedVersionId === 'real-time') {
                    exportBtn.innerHTML = '📤 Export (Real-time)';
                } else {
                    exportBtn.innerHTML = '📤 Export (Chọn)';
                }
            }
        });
    });
    
    document.body.appendChild(panel);
    
    // Fix button images in cache panel
    fixButtonImages(panel);
    
    // Add event handlers AFTER appending to DOM
    setTimeout(() => {
        // Close panel handler
        const closeCachePanelBtn = document.getElementById('closeCachePanel');
        if (closeCachePanelBtn) {
            closeCachePanelBtn.onclick = () => {
                closeCacheHistoryPanel();
            };
        }
        
        // Import current cache handler
        const importCurrentCacheBtn = document.getElementById('importCurrentCache');
        if (importCurrentCacheBtn) {
            importCurrentCacheBtn.onclick = async () => {
                const currentNotes = loadVocabularyNotes();
                if (currentNotes.length === 0) {
                    alert('Không có dữ liệu từ vựng hiện tại để import!');
                    return;
                }
                
                await saveCacheVersion();
                alert(`Đã import ${currentNotes.length} từ vựng vào lịch sử cache!`);
                closeCacheHistoryPanel();
                
                // Refresh panel if user wants to see updated list
                setTimeout(() => openCacheHistoryPanel(), 100);
            };
        }
        
        // Export selected cache handler
        const exportSelectedCacheBtn = document.getElementById('exportSelectedCache');
        if (exportSelectedCacheBtn) {
            exportSelectedCacheBtn.onclick = async () => {
                if (!selectedVersionId) {
                    alert('Vui lòng chọn một phiên bản cache để export!');
                    return;
                }
                
                // Handle real-time version - apply real-time cache data to current vocabulary table
                if (selectedVersionId === 'real-time') {
                    // Get both real-time vocab and columns data from Chrome storage
                    Promise.all([loadRealTimeVocab(), loadRealTimeColumns()]).then(async ([realTimeData, realTimeColumns]) => {
                        if (!realTimeData || realTimeData.length === 0) {
                            alert('Không có dữ liệu real-time cache để export!');
                            return;
                        }
                        
                        // Replace current vocabulary data with real-time cache data
                        await saveVocabularyNotes(realTimeData);
                        
                        // Apply column configuration from real-time cache
                        if (realTimeColumns && realTimeColumns.length > 0) {
                            saveColumnConfig(realTimeColumns);
                            console.log('[Export] Applied column config:', realTimeColumns.length, 'columns');
                        }
                        
                        const columnInfo = realTimeColumns && realTimeColumns.length > 0 ? ` và ${realTimeColumns.length} cột` : '';
                        showNotification(`📤 Đã export ${realTimeData.length} từ vựng${columnInfo} từ real-time cache!`, 'success');
                        closeCacheHistoryPanel();
                        
                        // Refresh note sheet if it's open to show new data
                        const noteSheet = document.getElementById('noteSheet');
                        if (noteSheet && noteSheet.style.display === 'block') {
                            closeNoteSheet();
                            setTimeout(async () => await openNoteSheet(), 100);
                        }
                    }).catch(error => {
                        console.error('Error loading real-time cache:', error);
                        alert('Lỗi khi tải real-time cache!');
                    });
                    return;
                }
                
                // Handle saved cache versions
                const selectedVersion = cacheHistory.find(v => v.id === selectedVersionId);
                if (!selectedVersion) {
                    alert('Không tìm thấy phiên bản cache đã chọn!');
                    return;
                }
                
                // Replace current vocabulary data with selected version
                await saveVocabularyNotes(selectedVersion.data);
                
                // Apply column configuration if available in cache version
                if (selectedVersion.columns && selectedVersion.columns.length > 0) {
                    saveColumnConfig(selectedVersion.columns);
                    console.log('[Export] Applied cached column config:', selectedVersion.columns.length, 'columns');
                }
                
                const columnInfo = selectedVersion.columns && selectedVersion.columns.length > 0 ? ` và ${selectedVersion.columns.length} cột` : '';
                showNotification(`📤 Đã export ${selectedVersion.data.length} từ vựng${columnInfo} từ phiên bản ${selectedVersion.dateString}!`, 'success');
                closeCacheHistoryPanel();
                
                // Refresh note sheet if it's open
                const noteSheet = document.getElementById('noteSheet');
                if (noteSheet && noteSheet.style.display === 'block') {
                    closeNoteSheet();
                    setTimeout(async () => await openNoteSheet(), 100);
                }
            };
        }

        // Add handlers for Load and Delete buttons
        panel.querySelectorAll('.cache-load-btn').forEach(btn => {
            btn.onclick = async (e) => {
                e.stopPropagation(); // Prevent triggering the parent click
                const versionId = e.target.dataset.versionId;
                const version = cacheHistory.find(v => v.id === versionId);
                
                if (!version) {
                    alert('Không tìm thấy phiên bản cache!');
                    return;
                }
                
                const columnText = version.columnCount ? ` và ${version.columnCount} cột` : '';
                if (confirm(`Bạn có chắc muốn load ${version.noteCount} từ vựng${columnText} từ phiên bản ${version.dateString}? Dữ liệu hiện tại sẽ bị thay thế.`)) {
                    // Replace current vocabulary data with selected version
                    await saveVocabularyNotes(version.data);
                    
                    // Apply column configuration if available in cache version
                    if (version.columns && version.columns.length > 0) {
                        saveColumnConfig(version.columns);
                        console.log('[Load] Applied cached column config:', version.columns.length, 'columns');
                    }
                    
                    const columnInfo = version.columns && version.columns.length > 0 ? ` và ${version.columns.length} cột` : '';
                    showNotification(`✅ Đã load ${version.data.length} từ vựng${columnInfo} từ phiên bản ${version.dateString}!`, 'success');
                    closeCacheHistoryPanel();
                    
                    // Refresh note sheet if it's open
                    const noteSheet = document.getElementById('noteSheet');
                    if (noteSheet && noteSheet.style.display === 'block') {
                        closeNoteSheet();
                        setTimeout(async () => await openNoteSheet(), 100);
                    }
                }
            };
        });

        panel.querySelectorAll('.cache-delete-btn').forEach(btn => {
            btn.onclick = async (e) => {
                e.stopPropagation(); // Prevent triggering the parent click
                const versionId = e.target.dataset.versionId;
                const version = cacheHistory.find(v => v.id === versionId);
                
                if (!version) {
                    alert('Không tìm thấy phiên bản cache!');
                    return;
                }
                
                if (confirm(`Bạn có chắc muốn xóa phiên bản ${version.dateString}? (${version.noteCount} từ vựng)\n\nHành động này không thể hoàn tác!`)) {
                    try {
                        await deleteCacheVersion(versionId);
                        showNotification(`🗑️ Đã xóa phiên bản ${version.dateString}`, 'success');
                        
                        // Refresh the panel
                        closeCacheHistoryPanel();
                        setTimeout(() => openCacheHistoryPanel(), 100);
                    } catch (error) {
                        console.error('Error deleting cache version:', error);
                        alert('Lỗi khi xóa phiên bản cache!');
                    }
                }
            };
        });
    }, 50);
}

function closeCacheHistoryPanel() {
    const panel = document.getElementById('cacheHistoryPanel');
    if (panel) {
        document.body.removeChild(panel);
    }
}

// Delete a specific cache version
async function deleteCacheVersion(versionId) {
    try {
        // Check if Chrome extension APIs are available
        if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) {
            console.warn('Chrome storage API not available, using localStorage fallback');
            let cacheHistory = JSON.parse(localStorage.getItem('cheemsubs_cache_history') || '[]');
            cacheHistory = cacheHistory.filter(version => version.id !== versionId);
            localStorage.setItem('cheemsubs_cache_history', JSON.stringify(cacheHistory));
            return;
        }
        
        // Get existing cache history from Chrome storage
        return new Promise((resolve, reject) => {
            chrome.storage.local.get(['cheemsubs_cache_history'], (result) => {
                if (chrome.runtime.lastError) {
                    console.warn('Chrome storage error:', chrome.runtime.lastError);
                    // Fallback to localStorage
                    let cacheHistory = JSON.parse(localStorage.getItem('cheemsubs_cache_history') || '[]');
                    cacheHistory = cacheHistory.filter(version => version.id !== versionId);
                    localStorage.setItem('cheemsubs_cache_history', JSON.stringify(cacheHistory));
                    resolve();
                } else {
                    let cacheHistory = result.cheemsubs_cache_history || [];
                    cacheHistory = cacheHistory.filter(version => version.id !== versionId);
                    
                    // Save back to Chrome storage
                    chrome.storage.local.set({ cheemsubs_cache_history: cacheHistory }, () => {
                        if (chrome.runtime.lastError) {
                            reject(chrome.runtime.lastError);
                        } else {
                            resolve();
                        }
                    });
                }
            });
        });
    } catch (error) {
        console.error('Error deleting cache version:', error);
        // Fallback to localStorage if Chrome storage fails
        let cacheHistory = JSON.parse(localStorage.getItem('cheemsubs_cache_history') || '[]');
        cacheHistory = cacheHistory.filter(version => version.id !== versionId);
        localStorage.setItem('cheemsubs_cache_history', JSON.stringify(cacheHistory));
    }
}

// Real-time sync + Version history system
async function syncRealTimeVocab(notes) {
    try {
        // Thêm cấu hình cột vào cache realtime
        const columns = loadColumnConfig();
        const realTimeData = {
            notes: notes || [],
            columns: columns || [],
            noteCount: notes ? notes.length : 0,
            columnCount: columns ? columns.length : 0,
            lastUpdated: new Date().toISOString()
        };
        
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            return new Promise((resolve) => {
                chrome.storage.local.set({ 
                    cheemsubs_current_vocab: realTimeData 
                }, () => {
                    if (chrome.runtime.lastError) {
                        console.warn('Chrome storage error syncing real-time vocab:', chrome.runtime.lastError);
                    } else {
                        console.log('[RealTime] Synced cache with', realTimeData.noteCount, 'notes and', realTimeData.columnCount, 'columns');
                    }
                    resolve();
                });
            });
        }
    } catch (error) {
        console.error('Error syncing real-time vocab:', error);
    }
}

// Auto-save cache when vocabulary notes are updated
const originalSaveVocabularyNotes = saveVocabularyNotes;
let lastVersionSaveCount = 0;

saveVocabularyNotes = async function(notes) {
    await originalSaveVocabularyNotes(notes);
    
    // Real-time sync: Always update current vocab immediately
    syncRealTimeVocab(notes);
    
    // Version history: Save every 5 new notes added
    const noteCount = notes ? notes.length : 0;
    const newNotesAdded = noteCount - lastVersionSaveCount;
    
    if (newNotesAdded >= 5) {
        saveCacheVersion().catch(console.error);
        lastVersionSaveCount = noteCount;
    }
};

// Auto import real-time cache when loading subtitles
async function autoImportRealTimeCache() {
    try {
        // Load both vocabulary data and column configuration from real-time cache
        const [realTimeData, realTimeColumns] = await Promise.all([
            loadRealTimeVocab(), 
            loadRealTimeColumns()
        ]);
        
        if (realTimeData && realTimeData.length > 0) {
            // Replace current vocabulary data with real-time cache data
            await saveVocabularyNotes(realTimeData);
            
            // Apply column configuration from real-time cache
            if (realTimeColumns && realTimeColumns.length > 0) {
                saveColumnConfig(realTimeColumns);
                console.log('[AutoImport] Applied column config:', realTimeColumns.length, 'columns');
            }
            
            // Show notification about auto import with both data and config info
            const columnInfo = realTimeColumns && realTimeColumns.length > 0 ? ` và ${realTimeColumns.length} cột` : '';
            showNotification(`🔄 Đã tự động nhập ${realTimeData.length} từ vựng${columnInfo} từ real-time cache!`, 'success');
            
            return realTimeData.length;
        }
        return 0;
    } catch (error) {
        console.error('Error auto importing real-time cache:', error);
        return 0;
    }
}

// Unified message listener for all content script functionality
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    console.log('Content script received message:', request.action);
    
    // Handle subtitle loading
    if (request.action === 'loadSubtitles') {
        (async () => {
            try {
                console.log('Processing loadSubtitles request...');
                const subs = parseSRT(request.content);
                const video = document.querySelector('video');
                
                if (!video) {
                    console.log('No video found on page');
                    sendResponse({ success: false, error: 'Không tìm thấy video trên trang này' });
                    return;
                }
                
                console.log('Showing subtitles...');
                showSubtitle(subs, video);
                
                // Auto import real-time cache after loading subtitles
                try {
                    console.log('Auto importing real-time cache...');
                    const importedCount = await autoImportRealTimeCache();
                    if (importedCount > 0) {
                        console.log(`Auto imported ${importedCount} vocabulary items from real-time cache`);
                    }
                } catch (cacheError) {
                    console.error('Error importing real-time cache:', cacheError);
                }
                
                console.log('Subtitles loaded successfully');
                sendResponse({ success: true, message: 'Phụ đề đã được tải thành công' });
            } catch (error) {
                console.error('Error in loadSubtitles:', error);
                sendResponse({ success: false, error: error.message });
            }
        })();
        return true;
    }
    
    // Connection test
    if (request.action === 'ping') {
        console.log('Responding to ping');
        sendResponse({ success: true, message: 'pong' });
        return true;
    }
    
    // Video flashcard operations with background bridge
    if (request.action === 'playFlashcardVideo') {
        playFlashcardVideoWithBridge(request.noteId, request.settings)
            .then(player => {
                sendResponse({ 
                    success: true, 
                    message: 'Video flashcard started',
                    player: !!player 
                });
            })
            .catch(error => {
                sendResponse({ 
                    success: false, 
                    error: error.message 
                });
            });
        return true;
    }
    
    if (request.action === 'getVideoFlashcardList') {
        getAllVideoFlashcardsWithBridge()
            .then(videos => {
                sendResponse({ 
                    success: true, 
                    videos: videos 
                });
            })
            .catch(error => {
                sendResponse({ 
                    success: false, 
                    error: error.message 
                });
            });
        return true;
    }
    
    if (request.action === 'recordVideoFlashcard') {
        const video = document.querySelector('video');
        if (!video) {
            sendResponse({ 
                success: false, 
                error: 'No video found on this page' 
            });
            return;
        }
        
        const startTime = video.currentTime || 0;
        const endTime = Math.min(startTime + 60, video.duration || 60);
        
        startVideoRecording(startTime, endTime, null, 'flashcard')
            .then(result => {
                sendResponse({ 
                    success: true, 
                    message: 'Video flashcard recording started',
                    recordingId: result.recordingId 
                });
            })
            .catch(error => {
                sendResponse({ 
                    success: false, 
                    error: error.message 
                });
            });
        return true;
    }
    
    if (request.action === 'getFlashcardStorageInfo') {
        getFlashcardStorageInfoWithBridge()
            .then(info => {
                sendResponse({ 
                    success: true, 
                    storage: info 
                });
            })
            .catch(error => {
                sendResponse({ 
                    success: false, 
                    error: error.message 
                });
            });
        return true;
    }
    
    return false;
});

// Enhanced video recording functions for video column with cross-website support
function createVideoButton(noteId, videoData) {
    const button = document.createElement('button');
    button.className = 'video-btn';
    button.dataset.noteId = noteId;
    
    // Initialize button with loading state
    button.textContent = '⏳';
    button.style.cssText = `
        background: #666;
        color: white;
        border: none;
        padding: 4px 8px;
        border-radius: 3px;
        cursor: wait;
        font-size: 12px;
        margin-left: 2px;
    `;
    button.disabled = true;
    button.title = 'Đang kiểm tra video...';
    
    // Async function to check video availability from multiple sources
    (async () => {
        try {
            // Check if we have local video data available
            const hasLocalVideo = videoData && videoData.blob;
            
            // Check if currently in recording state (record button is green/recording complete)
            const recordBtn = document.getElementById('recordBtn');
            const isRecordingComplete = recordBtn && (
                recordBtn.style.background === 'rgba(0, 200, 0, 0.8)' || 
                recordBtn.style.background === 'rgb(0, 200, 0)' ||
                recordBtn.style.background === 'rgb(76, 175, 80)' || 
                recordBtn.textContent === '✅' ||
                (recordBtn.title && recordBtn.title.includes('Xem video đã ghi'))
            );
            
            // Check for cross-website video via background bridge
            let hasCrossWebsiteVideo = false;
            try {
                const response = await chrome.runtime.sendMessage({
                    action: 'getVideoRegistry'
                });
                
                if (response && response.success && response.registry[noteId]) {
                    hasCrossWebsiteVideo = true;
                }
            } catch (error) {
                console.warn('Could not check cross-website video:', error);
            }
            
            // Determine button state based on video availability
            if (hasLocalVideo) {
                // Has local video data - blue play button
                setupPlayButton(button, noteId, 'local');
            } else if (hasCrossWebsiteVideo) {
                // Has cross-website video - orange/yellow play button
                setupPlayButton(button, noteId, 'cross-website');
            } else if (isRecordingComplete) {
                // No video data but recording is complete - green save button
                setupSaveButton(button, noteId);
            } else {
                // No video available - grey disabled button
                setupDisabledButton(button);
            }
        } catch (error) {
            console.error('Error checking video availability:', error);
            setupDisabledButton(button);
        }
    })();
    
    return button;
}

// Helper function to set up play button for local video
function setupPlayButton(button, noteId, videoType) {
    const isLocal = videoType === 'local';
    const buttonColor = isLocal ? '#2196f3' : '#ff9800'; // Blue for local, Orange for cross-website
    const buttonText = '▶️';
    
    button.textContent = buttonText;
    button.title = isLocal ? 'Phát video đã lưu (Local)' : 'Phát video từ website khác';
    button.style.cssText = `
        background: ${buttonColor};
        color: white;
        border: none;
        padding: 4px 8px;
        border-radius: 3px;
        cursor: pointer;
        font-size: 12px;
        margin-left: 2px;
        position: relative;
        transition: all 0.2s ease;
    `;
    
    // Add small indicator for cross-website videos
    if (!isLocal) {
        const indicator = document.createElement('span');
        indicator.textContent = '🌐';
        indicator.style.cssText = `
            position: absolute;
            top: -2px;
            right: -2px;
            font-size: 8px;
            background: rgba(0,0,0,0.7);
            border-radius: 50%;
            width: 12px;
            height: 12px;
            display: flex;
            align-items: center;
            justify-content: center;
        `;
        button.appendChild(indicator);
    }
    
    button.disabled = false;
    button.onclick = async () => {
        console.log(`[Content] Video button clicked! noteId: ${noteId}, videoType: ${videoType}`);
        
        try {
            if (isLocal) {
                console.log(`[Content] Playing local video for noteId: ${noteId}`);
                playVideoFromData(noteId);
            } else {
                console.log(`[Content] Playing cross-website video for noteId: ${noteId}`);
                await playFlashcardVideoWithBridge(noteId);
            }
        } catch (error) {
            console.error(`[Content] Error in button click handler:`, error);
            showNotification({
                type: 'error',
                message: `Lỗi khi phát video: ${error.message}`,
                duration: 4000
            });
        }
    };
    
    // Hover effects
    button.onmouseenter = () => {
        button.style.background = isLocal ? '#1976d2' : '#f57c00';
        button.style.transform = 'scale(1.05)';
    };
    button.onmouseleave = () => {
        button.style.background = buttonColor;
        button.style.transform = 'scale(1)';
    };
}

// Helper function to set up save button for completed recording
function setupSaveButton(button, noteId) {
    button.textContent = '💾';
    button.style.cssText = `
        background: #4caf50;
        color: white;
        border: none;
        padding: 4px 8px;
        border-radius: 3px;
        cursor: pointer;
        font-size: 12px;
        margin-left: 2px;
        transition: background-color 0.2s ease;
    `;
    button.title = 'Lưu video đã ghi';
    button.disabled = false;
    button.onclick = async () => {
        try {
            await saveVideoFromRecord(noteId);
            // After saving, update to local play button
            setupPlayButton(button, noteId, 'local');
        } catch (error) {
            console.error('Error saving video:', error);
            showNotification('Lỗi khi lưu video: ' + error.message, 'error');
        }
    };
}

// Helper function to set up disabled button
function setupDisabledButton(button) {
    button.textContent = '📹';
    button.style.cssText = `
        background: #666;
        color: white;
        border: none;
        padding: 4px 8px;
        border-radius: 3px;
        cursor: not-allowed;
        font-size: 12px;
        opacity: 0.5;
        margin-left: 2px;
    `;
    button.disabled = true;
    button.title = 'Không có video để phát';
}

// Function to save video from record button to vocabulary note
async function saveVideoFromRecord(noteId) {
    try {
        // Get the recorded video blob from the record button state
        const recordedVideoBlob = window.recordedVideoBlob;
        if (!recordedVideoBlob) {
            console.error('No recorded video found');
            return;
        }
        
        // Create video data object
        const videoData = {
            blob: recordedVideoBlob,
            timestamp: Date.now(),
            duration: window.recordedVideoDuration || 0,
            url: window.location.href
        };
        
        // Save to IndexedDB
        await saveVideoData(noteId, videoData);
        
        // Register video in background script for cross-website access
        try {
            const notes = await loadVocabularyNotes();
            const note = notes.find(n => String(n.id) === String(noteId));
            
            if (note) {
                await chrome.runtime.sendMessage({
                    action: 'registerVideo',
                    videoId: noteId,
                    metadata: {
                        term: note.term || 'Unknown Term',
                        definition: note.definition || '',
                        example: note.example || '',
                        sourceWebsite: window.location.hostname,
                        sourceUrl: window.location.href,
                        createdAt: Date.now(),
                        flashcardSettings: {
                            autoplay: true,
                            loop: true,
                            volume: 0.8,
                            speed: 1.0
                        }
                    }
                });
                console.log('Video registered in background for cross-website access:', noteId);
            }
        } catch (error) {
            console.warn('Failed to register video in background:', error);
        }
        
        console.log('Video saved for note:', noteId);
        
        // Show success notification
        const notification = document.createElement('div');
        notification.textContent = 'Video saved successfully!';
        notification.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: rgba(76, 175, 80, 0.9);
            color: white;
            padding: 8px 16px;
            border-radius: 4px;
            font-size: 14px;
            z-index: 999999999;
            pointer-events: none;
        `;
        document.body.appendChild(notification);
        setTimeout(() => {
            if (notification.parentElement) {
                document.body.removeChild(notification);
            }
        }, 1500);
        
    } catch (error) {
        console.error('Error saving video:', error);
    }
}

// Function to play video from saved data
function playVideoFromData(noteId) {
    // Get saved video data and play it in a modal
    getVideoData(noteId).then(videoData => {
        if (videoData && videoData.blob) {
            // Create video player modal
            const modal = document.createElement('div');
            modal.style.cssText = `
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(0, 0, 0, 0.8);
                z-index: 999999999;
                display: flex;
                align-items: center;
                justify-content: center;
            `;
            
            const video = document.createElement('video');
            video.controls = true;
            video.autoplay = true;
            video.loop = true;
            video.style.cssText = `
                max-width: 90%;
                max-height: 90%;
                background: black;
                object-fit: cover;
                border-radius: 8px;
            `;
            
            // Convert blob to URL
            const videoUrl = URL.createObjectURL(videoData.blob);
            video.src = videoUrl;
            
            // Close modal when clicking outside video
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    URL.revokeObjectURL(videoUrl);
                    document.body.removeChild(modal);
                }
            });
            
            // Close modal with Escape key
            const handleKeydown = (e) => {
                if (e.key === 'Escape') {
                    URL.revokeObjectURL(videoUrl);
                    document.body.removeChild(modal);
                    document.removeEventListener('keydown', handleKeydown);
                }
            };
            document.addEventListener('keydown', handleKeydown);
            
            modal.appendChild(video);
            document.body.appendChild(modal);
        }
    });
}

// Function to update all video buttons in vocabulary table when record state changes
async function updateAllVideoButtons() {
    const videoButtons = document.querySelectorAll('.video-btn');
    const updatePromises = [];
    
    videoButtons.forEach((btn) => {
        const noteId = btn.dataset.noteId;
        if (noteId) {
            updatePromises.push(updateVideoButtonForNote(noteId));
        }
    });
    
    await Promise.all(updatePromises);
}

// Function to update only a specific video button without re-rendering entire table
async function updateVideoButtonForNote(noteId) {
    const videoBtn = document.querySelector(`[data-note-id="${noteId}"].video-btn`);
    if (!videoBtn) return;
    
    try {
        const videoData = await getVideoData(noteId);
        const hasLocalVideo = videoData && videoData.blob;
        
        // Check if currently in recording state (record button is green/recording complete)
        const recordBtn = document.getElementById('recordBtn');
        const isRecordingComplete = recordBtn && (
            recordBtn.style.background === 'rgba(0, 200, 0, 0.8)' || 
            recordBtn.style.background === 'rgb(0, 200, 0)' ||
            recordBtn.style.background === 'rgb(76, 175, 80)' || 
            recordBtn.textContent === '✅' ||
            (recordBtn.title && recordBtn.title.includes('Xem video đã ghi'))
        );
        
        // Check for cross-website video via background bridge
        let hasCrossWebsiteVideo = false;
        try {
            const response = await chrome.runtime.sendMessage({
                action: 'getVideoRegistry'
            });
            
            if (response && response.success && response.registry[noteId]) {
                hasCrossWebsiteVideo = true;
            }
        } catch (error) {
            console.warn('Could not check cross-website video:', error);
        }
        
        // Clear any existing indicators
        const existingIndicator = videoBtn.querySelector('span');
        if (existingIndicator) {
            existingIndicator.remove();
        }
        
        if (hasLocalVideo) {
            // Local video - Blue play button
            setupPlayButton(videoBtn, noteId, 'local');
        } else if (hasCrossWebsiteVideo) {
            // Cross-website video - Orange play button
            setupPlayButton(videoBtn, noteId, 'cross-website');
        } else if (isRecordingComplete) {
            // Recording completed - Green save button
            setupSaveButton(videoBtn, noteId);
        } else {
            // No video available - Grey disabled button
            setupDisabledButton(videoBtn);
        }
    } catch (error) {
        console.error('Failed to update video button for note:', noteId, error);
    }
}

// Video data storage functions - using IndexedDB for blob storage
async function saveVideoData(noteId, videoData) {
    try {
        // Store video data in a separate IndexedDB database for blobs
        await initVideoStorage();
        
        // Create video record with blob and metadata
        const videoRecord = {
            noteId: String(noteId),
            blob: videoData.blob,
            startTime: videoData.startTime,
            endTime: videoData.endTime,
            duration: videoData.duration,
            url: videoData.url,
            quality: videoData.quality,
            createdAt: videoData.createdAt || new Date(),
            recordingId: videoData.recordingId
        };
        
        // Save to video storage
        await saveVideoRecord(videoRecord);
        
        // Update vocabulary note to indicate video exists (without blob)
        const notes = await loadVocabularyNotes();
        const noteIndex = notes.findIndex(note => String(note.id) === String(noteId));
        if (noteIndex !== -1) {
            notes[noteIndex].video = JSON.stringify({
                hasVideo: true,
                startTime: videoData.startTime,
                endTime: videoData.endTime,
                duration: videoData.duration,
                url: videoData.url,
                createdAt: videoData.createdAt || new Date(),
                recordingId: videoData.recordingId
            });
            await saveVocabularyNotes(notes);
        }
        
        console.log('Video data saved successfully for note:', noteId);
    } catch (error) {
        console.error('Failed to save video data:', error);
        throw error;
    }
}

// Save video from current recording to vocabulary note
async function saveVideoFromRecord(noteId) {
    try {
        // Get current recording ID from global state
        const recordingId = window.currentRecordingId;
        if (!recordingId) {
            throw new Error('Không tìm thấy video đã ghi');
        }
        
        // Load recording from IndexedDB
        const recording = await loadRecording(recordingId);
        if (!recording || !recording.videoData) {
            throw new Error('Không thể tải video đã ghi');
        }
        
        // Create video data object for saving
        const videoData = {
            blob: recording.videoData,
            startTime: recording.startTime,
            endTime: recording.endTime,
            duration: recording.duration,
            url: recording.originalUrl,
            quality: recording.quality,
            createdAt: recording.createdAt,
            recordingId: recordingId
        };
        
        // Save to vocabulary note
        await saveVideoData(noteId, videoData);
        
        showNotification('Đã lưu video vào từ vựng!', 'success');
        
        // Update video button for this note
        await updateVideoButtonForNote(noteId);
        
        return true;
    } catch (error) {
        console.error('Failed to save video from record:', error);
        showNotification('Lỗi khi lưu video: ' + error.message, 'error');
        return false;
    }
}

async function getVideoData(noteId) {
    try {
        // First check if note has video metadata
        const notes = await loadVocabularyNotes();
        const note = notes.find(note => String(note.id) === String(noteId));
        
        if (note && note.video) {
            let videoMeta;
            try {
                videoMeta = JSON.parse(note.video);
            } catch (e) {
                console.error('Error parsing video metadata:', e);
                return null;
            }
            
            if (videoMeta.hasVideo) {
                // Load actual blob data from video storage
                await initVideoStorage();
                const videoRecord = await loadVideoRecord(String(noteId));
                
                if (videoRecord && videoRecord.blob) {
                    // Return complete video data with blob
                    return {
                        blob: videoRecord.blob,
                        startTime: videoRecord.startTime,
                        endTime: videoRecord.endTime,
                        duration: videoRecord.duration,
                        url: videoRecord.url,
                        quality: videoRecord.quality,
                        createdAt: videoRecord.createdAt,
                        recordingId: videoRecord.recordingId
                    };
                } else {
                    console.warn('Video metadata exists but blob not found for note:', noteId);
                    return null;
                }
            } else {
                // Legacy format - try to return as-is
                return videoMeta;
            }
        }
        
        return null;
    } catch (error) {
        console.error('Error loading video data for note:', noteId, error);
        return null;
    }
}

// Font settings functions
function loadFontSettings() {
    const defaultSettings = {
        fontFamily: "Kosugi Maru",
        fontSize: 18,
        color: '#4CAF50',
        textShadow: 2,
        fontWeight: 'bold'
    };
    
    try {
        const saved = localStorage.getItem('flashcardFontSettings');
        return saved ? { ...defaultSettings, ...JSON.parse(saved) } : defaultSettings;
    } catch (e) {
        return defaultSettings;
    }
}

function saveFontSettings() {
    const fontFamily = document.getElementById('fontFamily').value;
    const fontSize = parseInt(document.getElementById('fontSize').value);
    const fontWeight = document.getElementById('fontWeight').value;
    const textShadow = parseInt(document.getElementById('textShadow').value);
    
    // Get selected color
    const selectedColor = document.querySelector('.color-option[style*="border: 2px solid white"]');
    const color = selectedColor ? selectedColor.dataset.color : '#4CAF50';
    
    const settings = {
        fontFamily,
        fontSize,
        color,
        textShadow,
        fontWeight
    };
    
    localStorage.setItem('flashcardFontSettings', JSON.stringify(settings));
}

function updateFlashcardText() {
    const settings = loadFontSettings();
    
    // Find all text elements in flashcard window
    const flashcardWindow = document.getElementById('flashcardWindow');
    if (!flashcardWindow) return;
    
    // Update all text elements in flashcard - both front and back
    const allTextElements = flashcardWindow.querySelectorAll(`
        #flashcardContent,
        #flashcardContent *,
        #cardBack,
        #cardBack *,
        .field-content,
        .column-content,
        div[style*="font-family"],
        span[style*="font-family"],
        p[style*="font-family"],
        h3[style*="font-family"]
    `);
    
    allTextElements.forEach(element => {
        // Apply font settings to all text elements
        element.style.fontFamily = settings.fontFamily;
        element.style.fontSize = settings.fontSize + 'px';
        element.style.color = settings.color;
        element.style.fontWeight = settings.fontWeight;
        element.style.textShadow = `
            -${settings.textShadow}px -${settings.textShadow}px 0 #000,
             0px -${settings.textShadow}px 0 #000,
             ${settings.textShadow}px -${settings.textShadow}px 0 #000,
            -${settings.textShadow}px  0px 0 #000,
             ${settings.textShadow}px  0px 0 #000,
            -${settings.textShadow}px  ${settings.textShadow}px 0 #000,
             0px  ${settings.textShadow}px 0 #000,
             ${settings.textShadow}px  ${settings.textShadow}px 0 #000
        `;
    });
    
    // Also specifically update the main flashcard content container
    const flashcardContent = document.getElementById('flashcardContent');
    if (flashcardContent) {
        flashcardContent.style.fontFamily = settings.fontFamily;
        flashcardContent.style.fontSize = settings.fontSize + 'px';
        flashcardContent.style.color = settings.color;
        flashcardContent.style.fontWeight = settings.fontWeight;
        flashcardContent.style.textShadow = `
            -${settings.textShadow}px -${settings.textShadow}px 0 #000,
             0px -${settings.textShadow}px 0 #000,
             ${settings.textShadow}px -${settings.textShadow}px 0 #000,
            -${settings.textShadow}px  0px 0 #000,
             ${settings.textShadow}px  0px 0 #000,
            -${settings.textShadow}px  ${settings.textShadow}px 0 #000,
             0px  ${settings.textShadow}px 0 #000,
             ${settings.textShadow}px  ${settings.textShadow}px 0 #000
        `;
    }
}

// ==================== DATA MANAGEMENT SYSTEM ====================

// Get IndexedDB storage usage estimate
async function getStorageUsage() {
    try {
        if ('storage' in navigator && 'estimate' in navigator.storage) {
            const estimate = await navigator.storage.estimate();
            return {
                quota: estimate.quota || 0,
                usage: estimate.usage || 0,
                available: (estimate.quota || 0) - (estimate.usage || 0)
            };
        } else {
            // Fallback for browsers that don't support storage estimate
            return {
                quota: 'Unknown',
                usage: 'Unknown', 
                available: 'Unknown'
            };
        }
    } catch (error) {
        console.error('Error getting storage usage:', error);
        return {
            quota: 'Error',
            usage: 'Error',
            available: 'Error'
        };
    }
}

// Get all video files from both IndexedDB databases
async function getAllVideoFiles() {
    const videoFiles = [];
    
    try {
        // Get temporary recordings from CheemsRecordings
        await initRecordingsDB();
        const tempRecordings = await getAllRecordings();
        
        for (const recording of tempRecordings) {
            videoFiles.push({
                id: recording.id,
                type: 'temporary',
                database: 'CheemsRecordings',
                size: recording.videoData ? recording.videoData.size : 0,
                duration: recording.duration || 0,
                createdAt: recording.createdAt || new Date(),
                title: recording.videoTitle || 'Untitled',
                noteId: recording.noteId || null
            });
        }
        
        // Get permanent videos from CheemsUbs_VideoStorage
        await initVideoStorage();
        const permanentVideos = await getAllVideoRecords();
        
        for (const video of permanentVideos) {
            videoFiles.push({
                id: video.noteId,
                type: 'permanent',
                database: 'CheemsUbs_VideoStorage',
                size: video.blob ? video.blob.size : 0,
                duration: video.duration || 0,
                createdAt: video.createdAt || new Date(),
                title: `Note ID: ${video.noteId}`,
                noteId: video.noteId
            });
        }
        
    } catch (error) {
        console.error('Error getting video files:', error);
    }
    
    return videoFiles;
}

// Get all recordings from CheemsRecordings database
async function getAllRecordings() {
    if (!recordingsDB) await initRecordingsDB();
    
    return new Promise((resolve, reject) => {
        const transaction = recordingsDB.transaction(['recordings'], 'readonly');
        const store = transaction.objectStore('recordings');
        const request = store.getAll();
        
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

// Get all video records from CheemsUbs_VideoStorage database
async function getAllVideoRecords() {
    if (!videoStorageDB) await initVideoStorage();
    
    return new Promise((resolve, reject) => {
        const transaction = videoStorageDB.transaction(['videos'], 'readonly');
        const store = transaction.objectStore('videos');
        const request = store.getAll();
        
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

// Delete selected video files
async function deleteSelectedVideos(selectedIds) {
    const deletedCount = { temporary: 0, permanent: 0 };
    
    try {
        // Delete from temporary recordings
        await initRecordingsDB();
        for (const id of selectedIds.temporary || []) {
            await deleteRecording(id);
            deletedCount.temporary++;
        }
        
        // Delete from permanent videos
        await initVideoStorage();
        for (const noteId of selectedIds.permanent || []) {
            await deleteVideoRecord(noteId);
            deletedCount.permanent++;
        }
        
    } catch (error) {
        console.error('Error deleting videos:', error);
        throw error;
    }
    
    return deletedCount;
}

// Get all image data for management
async function getAllImageData() {
    try {
        const [vocabularyNotes, screenshots] = await Promise.all([
            loadVocabularyNotes(),
            getAllScreenshots()
        ]);
        
        const imageData = [];
        
        // Get images from vocabulary notes
        for (const note of vocabularyNotes) {
            if (note.image) {
                try {
                    const imageInfo = typeof note.image === 'string' ? JSON.parse(note.image) : note.image;
                    if (imageInfo && imageInfo.dataUrl) {
                        imageData.push({
                            id: `vocab_${note.id}`,
                            noteId: note.id,
                            type: 'vocabulary',
                            title: note.stt ? `STT ${note.stt}` : `Note ${note.id}`,
                            source: imageInfo.source || 'unknown',
                            filename: imageInfo.filename || 'Unknown',
                            size: imageInfo.dataUrl.length,
                            timestamp: imageInfo.timestamp || note.createdAt || new Date().toISOString(),
                            dataUrl: imageInfo.dataUrl,
                            inUse: true // Vocabulary images are always considered in use
                        });
                    }
                } catch (e) {
                    console.warn(`Failed to parse image data for note ${note.id}:`, e);
                }
            }
        }
        
        // Get screenshots from dedicated storage
        for (const screenshot of screenshots) {
            const isInUse = vocabularyNotes.some(note => String(note.id) === String(screenshot.noteId));
            imageData.push({
                id: screenshot.id,
                noteId: screenshot.noteId,
                type: 'screenshot',
                title: `Screenshot ${screenshot.noteId}`,
                source: 'screenshot',
                filename: screenshot.filename || 'screenshot.jpg',
                size: screenshot.size || screenshot.imageData.length,
                timestamp: screenshot.timestamp,
                dataUrl: screenshot.imageData,
                inUse: isInUse
            });
        }
        
        return imageData.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    } catch (error) {
        console.error('Error getting image data:', error);
        return [];
    }
}

// Get all screenshots from dedicated storage
async function getAllScreenshots() {
    try {
        const db = await initScreenshotStorage();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction(['screenshots'], 'readonly');
            const store = transaction.objectStore('screenshots');
            const request = store.getAll();
            
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    } catch (error) {
        console.warn('Failed to get screenshots:', error);
        return [];
    }
}

// Get storage usage by category
async function getStorageUsageByCategory() {
    try {
        const [vocabularyNotes, videoFiles, imageData] = await Promise.all([
            loadVocabularyNotes(),
            getAllVideoFiles(),
            getAllImageData()
        ]);
        
        const categories = {
            vocabulary: {
                name: 'Vocabulary Notes',
                icon: '📝',
                size: 0,
                count: vocabularyNotes.length,
                inUse: vocabularyNotes.length
            },
            videos: {
                name: 'Video Recordings',
                icon: '🎥',
                size: videoFiles.reduce((sum, file) => sum + file.size, 0),
                count: videoFiles.length,
                inUse: videoFiles.filter(f => f.type === 'permanent').length
            },
            images: {
                name: 'Screenshots & Images',
                icon: '🖼️',
                size: imageData.reduce((sum, img) => sum + img.size, 0),
                count: imageData.length,
                inUse: imageData.filter(img => img.inUse).length
            },
            audio: {
                name: 'Audio Loops',
                icon: '🎵',
                size: 0,
                count: 0,
                inUse: 0
            },
            cache: {
                name: 'Cache & Temporary',
                icon: '🗂️',
                size: 0,
                count: 0,
                inUse: 0
            }
        };
        
        // Calculate vocabulary data size
        const vocabDataSize = JSON.stringify(vocabularyNotes).length;
        categories.vocabulary.size = vocabDataSize;
        
        // Calculate audio data size
        let audioSize = 0;
        let audioCount = 0;
        let audioInUse = 0;
        
        for (const note of vocabularyNotes) {
            if (note.audio && note.audio.trim()) {
                try {
                    const audioData = JSON.parse(note.audio);
                    if (audioData.loopStartTime !== undefined) {
                        audioSize += JSON.stringify(audioData).length;
                        audioCount++;
                        audioInUse++;
                    }
                } catch (e) {
                    // Skip invalid audio data
                }
            }
        }
        
        categories.audio.size = audioSize;
        categories.audio.count = audioCount;
        categories.audio.inUse = audioInUse;
        
        return categories;
    } catch (error) {
        console.error('Error calculating storage usage by category:', error);
        return {};
    }
}

// Load video thumbnails for storage management
async function loadVideoThumbnails(videoFiles) {
    console.log('Loading thumbnails for', videoFiles.length, 'videos');
    
    for (const file of videoFiles) {
        try {
            const thumbnailVideo = document.getElementById(`thumbnail-${file.id}`);
            if (!thumbnailVideo) {
                console.warn(`Thumbnail video element not found for ${file.id}`);
                continue;
            }
            
            console.log(`Loading thumbnail for ${file.type} video:`, file.id);
            let videoBlob;
            
            if (file.type === 'temporary') {
                // Load from recordings database
                const recordingData = await loadRecording(file.id);
                console.log('Recording data:', recordingData ? 'found' : 'not found');
                if (recordingData && recordingData.videoData) {
                    videoBlob = recordingData.videoData;
                    console.log('Using videoData blob');
                } else if (recordingData && recordingData.videoBlob) {
                    videoBlob = recordingData.videoBlob;
                    console.log('Using videoBlob');
                }
            } else if (file.type === 'permanent') {
                // Load from video storage - file.id is the noteId for permanent videos
                const videoData = await loadVideoRecord(file.id);
                console.log('Video record data:', videoData ? 'found' : 'not found');
                if (videoData && videoData.blob) {
                    videoBlob = videoData.blob;
                    console.log('Using blob');
                } else if (videoData && videoData.videoBlob) {
                    videoBlob = videoData.videoBlob;
                    console.log('Using videoBlob');
                }
            }
            
            if (videoBlob) {
                console.log(`Creating object URL for video ${file.id}`);
                const videoUrl = URL.createObjectURL(videoBlob);
                thumbnailVideo.src = videoUrl;
                
                // Clean up URL after video loads or fails
                thumbnailVideo.addEventListener('loadedmetadata', () => {
                    console.log(`Video metadata loaded for ${file.id}, duration:`, thumbnailVideo.duration);
                    thumbnailVideo.currentTime = Math.min(thumbnailVideo.duration * 0.3, 2); // 30% or 2 seconds max
                });
                
                thumbnailVideo.addEventListener('error', (e) => {
                    console.error(`Video error for ${file.id}:`, e);
                    URL.revokeObjectURL(videoUrl);
                    thumbnailVideo.style.display = 'none';
                    thumbnailVideo.parentElement.innerHTML = '🎥';
                });
                
                thumbnailVideo.addEventListener('loadstart', () => {
                    console.log(`Video load started for ${file.id}`);
                });
                
                // Store URL for cleanup
                thumbnailVideo.dataset.objectUrl = videoUrl;
                console.log(`Thumbnail setup complete for ${file.id}`);
            } else {
                console.warn(`No video blob found for ${file.id}`);
                // No video data available
                thumbnailVideo.style.display = 'none';
                thumbnailVideo.parentElement.innerHTML = '🎥';
            }
            
        } catch (error) {
            console.error(`Failed to load thumbnail for video ${file.id}:`, error);
            const thumbnailVideo = document.getElementById(`thumbnail-${file.id}`);
            if (thumbnailVideo) {
                thumbnailVideo.style.display = 'none';
                thumbnailVideo.parentElement.innerHTML = '🎥';
            }
        }
    }
}

// Clean up video thumbnails when modal closes
function cleanupVideoThumbnails() {
    const thumbnailVideos = document.querySelectorAll('[id^="thumbnail-"]');
    thumbnailVideos.forEach(video => {
        if (video.dataset.objectUrl) {
            URL.revokeObjectURL(video.dataset.objectUrl);
        }
    });
}

// Show Data Management Modal
async function showDataManagementModal() {
    try {
        // Get storage usage and all data
        const [storageUsage, videoFiles, imageData, storageCategories] = await Promise.all([
            getStorageUsage(),
            getAllVideoFiles(),
            getAllImageData(),
            getStorageUsageByCategory()
        ]);
        
        // Create modal
        const modal = document.createElement('div');
        modal.id = 'dataManagementModal';
        modal.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.8);
            display: flex;
            justify-content: center;
            align-items: center;
            z-index: 10000;
        `;
        
        const modalContent = document.createElement('div');
        modalContent.style.cssText = `
            background: #1a1a1a;
            border: 2px solid #333;
            border-radius: 12px;
            padding: 20px;
            width: 600px;
            max-height: 80vh;
            overflow-y: auto;
            color: white;
            font-family: Arial, sans-serif;
        `;
        
        // Format storage sizes
        const formatSize = (bytes) => {
            if (typeof bytes !== 'number') return bytes;
            if (bytes === 0) return '0 B';
            const k = 1024;
            const sizes = ['B', 'KB', 'MB', 'GB'];
            const i = Math.floor(Math.log(bytes) / Math.log(k));
            return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
        };
        
        modalContent.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;">
                <h2 style="margin: 0; color: #4CAF50;">📊 Quản lý dữ liệu IndexedDB</h2>
                <button id="closeDataModal" style="background: #f44336; color: white; border: none; padding: 8px 16px; border-radius: 6px; cursor: pointer;">✕ Đóng</button>
            </div>
            
            <!-- Storage Usage Info -->
            <div style="background: #2a2a2a; padding: 15px; border-radius: 8px; margin-bottom: 20px;">
                <h3 style="margin: 0 0 10px 0; color: #fff;">💾 Tổng quan dung lượng</h3>
                <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; font-size: 14px; margin-bottom: 15px;">
                    <div style="text-align: center;">
                        <div style="color: #aaa;">Tối đa</div>
                        <div style="color: #4CAF50; font-weight: bold;">${formatSize(storageUsage.quota)}</div>
                    </div>
                    <div style="text-align: center;">
                        <div style="color: #aaa;">Đã dùng</div>
                        <div style="color: #ff9800; font-weight: bold;">${formatSize(storageUsage.usage)}</div>
                    </div>
                    <div style="text-align: center;">
                        <div style="color: #aaa;">Còn trống</div>
                        <div style="color: #2196F3; font-weight: bold;">${formatSize(storageUsage.available)}</div>
                    </div>
                </div>
                
                <!-- Storage Categories -->
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 12px;">
                    ${Object.entries(storageCategories).map(([key, category]) => `
                        <div style="
                            padding: 8px; 
                            border-radius: 6px; 
                            background: ${category.inUse > 0 ? 'rgba(76, 175, 80, 0.1)' : 'rgba(0, 0, 0, 0.3)'};
                            border: 1px solid ${category.inUse > 0 ? 'rgba(76, 175, 80, 0.3)' : 'rgba(255, 255, 255, 0.1)'};
                        ">
                            <div style="display: flex; align-items: center; margin-bottom: 4px;">
                                <span style="margin-right: 6px;">${category.icon}</span>
                                <span style="font-weight: bold; color: ${category.inUse > 0 ? '#4CAF50' : '#888'};">${category.name}</span>
                            </div>
                            <div style="color: #ccc;">${formatSize(category.size)} • ${category.count} items</div>
                            <div style="color: ${category.inUse > 0 ? '#4CAF50' : '#666'}; font-size: 11px;">
                                ${category.inUse > 0 ? `${category.inUse} đang sử dụng` : 'Không sử dụng'}
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>
            
            <!-- Video Files List -->
            <div style="background: #2a2a2a; padding: 15px; border-radius: 8px; margin-bottom: 20px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
                    <h3 style="margin: 0; color: #fff;">🎥 Danh sách video (${videoFiles.length} files)</h3>
                    <button id="deleteSelectedVideosBtn" style="background: #f44336; color: white; border: none; padding: 8px 16px; border-radius: 6px; cursor: pointer; opacity: 0.5;" disabled>🗑️ Xóa video đã chọn</button>
                </div>
                
                <div style="max-height: 250px; overflow-y: auto;">
                    ${videoFiles.length === 0 ? 
                        '<div style="text-align: center; color: #aaa; padding: 20px;">Không có video nào</div>' :
                        videoFiles.map(file => `
                            <div class="data-item" style="
                                display: flex; 
                                align-items: center; 
                                padding: 10px; 
                                border-bottom: 1px solid #333; 
                                background: ${file.type === 'permanent' ? 'rgba(76, 175, 80, 0.1)' : 'rgba(0, 0, 0, 0.3)'};
                                border-left: 3px solid ${file.type === 'permanent' ? '#4CAF50' : '#666'};
                            ">
                                <input type="checkbox" class="video-checkbox" data-id="${file.id}" data-type="${file.type}" style="margin-right: 10px; cursor: pointer;">
                                
                                <!-- Video Thumbnail -->
                                <div style="
                                    width: 60px; 
                                    height: 40px; 
                                    margin-right: 10px; 
                                    border-radius: 4px; 
                                    overflow: hidden; 
                                    border: 1px solid #444;
                                    background: #333;
                                    position: relative;
                                ">
                                    <video 
                                        id="thumbnail-${file.id}" 
                                        style="
                                            width: 100%; 
                                            height: 100%; 
                                            object-fit: cover; 
                                            display: block;
                                        "
                                        muted
                                        preload="metadata"
                                        onloadedmetadata="this.currentTime = this.duration * 0.3"
                                        onerror="this.style.display='none'; this.parentElement.innerHTML='🎥';"
                                    ></video>
                                    <div style="
                                        position: absolute; 
                                        bottom: 2px; 
                                        right: 2px; 
                                        background: rgba(0,0,0,0.7); 
                                        color: white; 
                                        padding: 1px 3px; 
                                        font-size: 9px; 
                                        border-radius: 2px;
                                    ">${Math.round(file.duration)}s</div>
                                </div>
                                
                                <div style="flex: 1;">
                                    <div style="font-weight: bold; color: ${file.type === 'permanent' ? '#4CAF50' : '#ccc'};">${file.title}</div>
                                    <div style="font-size: 12px; color: #aaa;">
                                        ${file.type === 'temporary' ? '📝 Tạm thời' : '💾 Đang sử dụng'} • 
                                        ${formatSize(file.size)} • 
                                        ${Math.round(file.duration)}s • 
                                        ${file.createdAt.toLocaleDateString()}
                                    </div>
                                </div>
                            </div>
                        `).join('')
                    }
                </div>
                
                ${videoFiles.length > 0 ? 
                    `<div style="margin-top: 10px; font-size: 12px; color: #aaa;">
                        Tổng dung lượng video: ${formatSize(videoFiles.reduce((sum, file) => sum + file.size, 0))}
                    </div>` : ''
                }
            </div>
            
            <!-- Image Files List -->
            <div style="background: #2a2a2a; padding: 15px; border-radius: 8px; margin-bottom: 20px;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
                    <h3 style="margin: 0; color: #fff;">🖼️ Danh sách ảnh (${imageData.length} files)</h3>
                    <button id="deleteSelectedImagesBtn" style="background: #f44336; color: white; border: none; padding: 8px 16px; border-radius: 6px; cursor: pointer; opacity: 0.5;" disabled>🗑️ Xóa ảnh đã chọn</button>
                </div>
                
                <div style="max-height: 300px; overflow-y: auto;">
                    ${imageData.length === 0 ? 
                        '<div style="text-align: center; color: #aaa; padding: 20px;">Không có ảnh nào</div>' :
                        imageData.map(image => `
                            <div class="data-item" style="
                                display: flex; 
                                align-items: center; 
                                padding: 10px; 
                                border-bottom: 1px solid #333; 
                                background: ${image.inUse ? 'rgba(76, 175, 80, 0.1)' : 'rgba(0, 0, 0, 0.3)'};
                                border-left: 3px solid ${image.inUse ? '#4CAF50' : '#666'};
                            ">
                                <input type="checkbox" class="image-checkbox" data-id="${image.id}" data-type="${image.type}" data-note-id="${image.noteId}" style="margin-right: 10px; cursor: pointer;">
                                
                                <!-- Thumbnail -->
                                <div style="
                                    width: 40px; 
                                    height: 40px; 
                                    margin-right: 10px; 
                                    border-radius: 4px; 
                                    overflow: hidden; 
                                    border: 1px solid #444;
                                    background: #333;
                                ">
                                    <img src="${image.dataUrl}" style="
                                        width: 100%; 
                                        height: 100%; 
                                        object-fit: cover; 
                                        display: block;
                                    " alt="Thumbnail" onerror="this.style.display='none'; this.parentElement.innerHTML='🖼️';">
                                </div>
                                
                                <div style="flex: 1;">
                                    <div style="font-weight: bold; color: ${image.inUse ? '#4CAF50' : '#ccc'};">${image.title}</div>
                                    <div style="font-size: 12px; color: #aaa;">
                                        ${image.source === 'screenshot' ? '📸 Screenshot' : image.source === 'upload' ? '📁 Upload' : '🖼️ Khác'} • 
                                        ${formatSize(image.size)} • 
                                        ${image.filename} •
                                        ${new Date(image.timestamp).toLocaleDateString()}
                                    </div>
                                    <div style="font-size: 11px; color: ${image.inUse ? '#4CAF50' : '#666'};">
                                        ${image.inUse ? '✅ Đang sử dụng trong vocabulary' : '⚪ Không được sử dụng'}
                                    </div>
                                </div>
                            </div>
                        `).join('')
                    }
                </div>
                
                ${imageData.length > 0 ? 
                    `<div style="margin-top: 10px; font-size: 12px; color: #aaa;">
                        Tổng dung lượng ảnh: ${formatSize(imageData.reduce((sum, img) => sum + img.size, 0))} • 
                        Đang sử dụng: ${imageData.filter(img => img.inUse).length}/${imageData.length}
                    </div>` : ''
                }
            </div>
        `;
        
        modal.appendChild(modalContent);
        document.body.appendChild(modal);
        
        // Load video thumbnails after modal is displayed
        setTimeout(() => {
            loadVideoThumbnails(videoFiles);
        }, 100);
        
        // Add event listeners
        document.getElementById('closeDataModal').addEventListener('click', () => {
            cleanupVideoThumbnails();
            document.body.removeChild(modal);
        });
        
        // Handle video checkbox selection
        const videoCheckboxes = modal.querySelectorAll('.video-checkbox');
        const deleteVideosBtn = document.getElementById('deleteSelectedVideosBtn');
        
        videoCheckboxes.forEach(checkbox => {
            checkbox.addEventListener('change', () => {
                const selectedCount = modal.querySelectorAll('.video-checkbox:checked').length;
                deleteVideosBtn.disabled = selectedCount === 0;
                deleteVideosBtn.style.opacity = selectedCount === 0 ? '0.5' : '1';
                deleteVideosBtn.textContent = `🗑️ Xóa video đã chọn (${selectedCount})`;
            });
        });
        
        // Handle image checkbox selection
        const imageCheckboxes = modal.querySelectorAll('.image-checkbox');
        const deleteImagesBtn = document.getElementById('deleteSelectedImagesBtn');
        
        imageCheckboxes.forEach(checkbox => {
            checkbox.addEventListener('change', () => {
                const selectedCount = modal.querySelectorAll('.image-checkbox:checked').length;
                deleteImagesBtn.disabled = selectedCount === 0;
                deleteImagesBtn.style.opacity = selectedCount === 0 ? '0.5' : '1';
                deleteImagesBtn.textContent = `🗑️ Xóa ảnh đã chọn (${selectedCount})`;
            });
        });
        
        // Handle delete selected videos
        deleteVideosBtn.addEventListener('click', async () => {
            const selectedCheckboxes = modal.querySelectorAll('.video-checkbox:checked');
            if (selectedCheckboxes.length === 0) return;
            
            if (!confirm(`Bạn có chắc muốn xóa ${selectedCheckboxes.length} video đã chọn?`)) return;
            
            try {
                deleteVideosBtn.disabled = true;
                deleteVideosBtn.textContent = '⏳ Đang xóa video...';
                
                const selectedIds = { temporary: [], permanent: [] };
                selectedCheckboxes.forEach(checkbox => {
                    const id = checkbox.dataset.id;
                    const type = checkbox.dataset.type;
                    selectedIds[type].push(id);
                });
                
                const deletedCount = await deleteSelectedVideos(selectedIds);
                
                showNotification(`Đã xóa ${deletedCount.temporary + deletedCount.permanent} video thành công!`, 'success');
                
                // Close modal and refresh
                cleanupVideoThumbnails();
                document.body.removeChild(modal);
                
            } catch (error) {
                console.error('Error deleting videos:', error);
                showNotification('Lỗi khi xóa video: ' + error.message, 'error');
                deleteVideosBtn.disabled = false;
                deleteVideosBtn.textContent = '🗑️ Xóa video đã chọn';
            }
        });
        
        // Handle delete selected images
        deleteImagesBtn.addEventListener('click', async () => {
            const selectedCheckboxes = modal.querySelectorAll('.image-checkbox:checked');
            if (selectedCheckboxes.length === 0) return;
            
            if (!confirm(`Bạn có chắc muốn xóa ${selectedCheckboxes.length} ảnh đã chọn?`)) return;
            
            try {
                deleteImagesBtn.disabled = true;
                deleteImagesBtn.textContent = '⏳ Đang xóa ảnh...';
                
                let deletedCount = 0;
                
                for (const checkbox of selectedCheckboxes) {
                    const imageId = checkbox.dataset.id;
                    const imageType = checkbox.dataset.type;
                    const noteId = checkbox.dataset.noteId;
                    
                    try {
                        if (imageType === 'vocabulary') {
                            // Remove image from vocabulary note
                            const notes = await loadVocabularyNotes();
                            const noteIndex = notes.findIndex(note => String(note.id) === String(noteId));
                            if (noteIndex !== -1) {
                                notes[noteIndex].image = '';
                                await saveVocabularyNotes(notes);
                                console.log('Removed image from vocabulary note:', noteId);
                            }
                        } else if (imageType === 'screenshot') {
                            // Delete from screenshot storage
                            await deleteScreenshot(imageId);
                            console.log('Deleted screenshot:', imageId);
                        }
                        deletedCount++;
                    } catch (error) {
                        console.error('Error deleting image:', imageId, error);
                    }
                }
                
                showNotification(`Đã xóa ${deletedCount} ảnh thành công!`, 'success');
                
                // Close modal and refresh
                cleanupVideoThumbnails();
                document.body.removeChild(modal);
                
            } catch (error) {
                console.error('Error deleting images:', error);
                showNotification('Lỗi khi xóa ảnh: ' + error.message, 'error');
                deleteImagesBtn.disabled = false;
                deleteImagesBtn.textContent = '🗑️ Xóa ảnh đã chọn';
            }
        });
        
        // Close on click outside
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                cleanupVideoThumbnails();
                document.body.removeChild(modal);
            }
        });
        
    } catch (error) {
        console.error('Error showing data management modal:', error);
        showNotification('Lỗi khi tải thông tin dữ liệu: ' + error.message, 'error');
    }
}

// ==================== BACKGROUND BRIDGE FUNCTIONS ====================

// Get all available video flashcards
async function getAllVideoFlashcards() {
    try {
        if (!videoStorageDB) await initVideoStorage();
        
        return new Promise((resolve, reject) => {
            const transaction = videoStorageDB.transaction(['videos'], 'readonly');
            const store = transaction.objectStore('videos');
            const request = store.getAll();
            
            request.onsuccess = () => {
                const videos = request.result.filter(video => video.isFlashcardVideo);
                // Sort by last accessed (most recent first)
                videos.sort((a, b) => new Date(b.lastAccessed) - new Date(a.lastAccessed));
                resolve(videos);
            };
            request.onerror = () => reject(request.error);
        });
    } catch (error) {
        console.error('Error getting video flashcards:', error);
        return [];
    }
}

// Get flashcard storage information
async function getFlashcardStorageInfo() {
    try {
        const videos = await getAllVideoFlashcards();
        
        // Calculate storage usage
        let totalSize = 0;
        let totalDuration = 0;
        
        for (const video of videos) {
            try {
                const recording = await loadRecording(video.recordingId);
                if (recording && recording.videoData) {
                    totalSize += recording.videoData.size;
                    totalDuration += recording.duration || 0;
                }
            } catch (error) {
                console.warn('Failed to get recording size for:', video.noteId);
            }
        }
        
        return {
            totalVideos: videos.length,
            maxVideos: STORAGE_LIMITS.maxRecordings,
            totalSize: totalSize,
            maxTotalSize: STORAGE_LIMITS.maxTotalStorage,
            totalDuration: totalDuration,
            maxDurationPerVideo: STORAGE_LIMITS.maxRecordingDuration,
            usagePercent: Math.round((totalSize / STORAGE_LIMITS.maxTotalStorage) * 100),
            videosPercent: Math.round((videos.length / STORAGE_LIMITS.maxRecordings) * 100),
            recentlyAdded: videos.slice(0, 5).map(v => ({
                id: v.noteId,
                term: v.term,
                website: v.sourceWebsite,
                createdAt: v.createdAt
            }))
        };
    } catch (error) {
        console.error('Error getting storage info:', error);
        return {
            totalVideos: 0,
            maxVideos: STORAGE_LIMITS.maxRecordings,
            totalSize: 0,
            maxTotalSize: STORAGE_LIMITS.maxTotalStorage,
            totalDuration: 0,
            error: error.message
        };
    }
}

// Initialize when page loads
document.addEventListener('DOMContentLoaded', () => {
    // Initialize video storage for flashcards
    initVideoStorage().catch(error => {
        console.error('Failed to initialize video storage:', error);
    });
    // Start lightweight prewarm for smoother recordings
    try { wirePrewarmToFirstVideo(); } catch(e) { /* ignore */ }
    // Try inject Anki send button after controls ready
    setTimeout(initCheemsubAnkiIntegration, 1500);
});

// ================== ANKI CONNECT INTEGRATION (Video Sentence Mining) ==================
const CHEEMSUB_ANKI_URL = 'http://127.0.0.1:8765';
const CHEEMSUB_ANKI_CONFIG_KEY = 'cheemsub_anki_cfg_v2';
const CHEEMSUB_ANKI_CONFIG_KEY_V3 = 'cheemsub_anki_cfg_v3';

function loadCheemsubAnkiConfig() {
    try {
        // Prefer V3 config
        const v3 = JSON.parse(localStorage.getItem(CHEEMSUB_ANKI_CONFIG_KEY_V3));
        if (v3 && typeof v3 === 'object') return v3;

        // Migrate from older V2 config if present
        const v2 = JSON.parse(localStorage.getItem(CHEEMSUB_ANKI_CONFIG_KEY));
        if (v2 && typeof v2 === 'object') {
            const migrated = {
                deckName: v2.deckName || '📀📽️video sentence mining',
                modelName: v2.modelName || 'video mining',
                tags: Array.isArray(v2.tags) ? v2.tags : ['cheemsub','mining','video'],
                apiKey: v2.apiKey,
                // fieldSources is per-Model field name -> source type
                fieldSources: {},
                customDefaults: {}
            };
            if (v2.fields && typeof v2.fields === 'object') {
                // Flip mapping: internal -> fieldName
                if (v2.fields.sentence) migrated.fieldSources[v2.fields.sentence] = 'sentence';
                if (v2.fields.furigana || v2.fields['sentence furigana']) migrated.fieldSources[v2.fields.furigana || v2.fields['sentence furigana']] = 'furigana';
                if (v2.fields.video) migrated.fieldSources[v2.fields.video] = 'video';
            }
            // Save as V3 and return
            localStorage.setItem(CHEEMSUB_ANKI_CONFIG_KEY_V3, JSON.stringify(migrated));
            return migrated;
        }

        // Default fresh config
        const fresh = {
            deckName: '📀📽️video sentence mining',
            modelName: 'video mining',
            tags: ['cheemsub','mining','video'],
            fieldSources: {},
            customDefaults: {}
        };
        localStorage.setItem(CHEEMSUB_ANKI_CONFIG_KEY_V3, JSON.stringify(fresh));
        return fresh;
    } catch(e){
        // Safe default
        const fresh = {
            deckName: '📀📽️video sentence mining',
            modelName: 'video mining',
            tags: ['cheemsub','mining','video'],
            fieldSources: {},
            customDefaults: {}
        };
        return fresh;
    }
}

function saveCheemsubAnkiConfig(cfg){
    try {
        localStorage.setItem(CHEEMSUB_ANKI_CONFIG_KEY_V3, JSON.stringify(cfg));
    } catch (e) {
        // fallback to old key
        localStorage.setItem(CHEEMSUB_ANKI_CONFIG_KEY, JSON.stringify(cfg));
    }
}

// Small helper cache to avoid repeated network on quick UI changes
const __ankiCache = {
    decks: null,
    models: null,
    fieldsByModel: new Map()
};

async function ankiInvoke(action, params={}) {
    const cfg = loadCheemsubAnkiConfig();
    const apiKey = cfg?.apiKey || undefined; // nếu user có set apiKey trong config
    const payload = apiKey ? { action, version: 6, params, key: apiKey } : { action, version: 6, params };
    const hosts = [CHEEMSUB_ANKI_URL, 'http://localhost:8765'];
    let lastError = null;
    for (const host of hosts) {
        try {
            const res = await fetch(host, {
                method: 'POST',
                headers: { 'Content-Type':'application/json' },
                body: JSON.stringify(payload)
            });
            const json = await res.json();
            if (json.error) throw new Error(json.error);
            return json.result;
        } catch (e) {
            lastError = e;
        }
    }
    // Fallback: nhờ background script proxy để vượt CORS / mixed content
    try {
        const result = await chrome.runtime.sendMessage({
            action: 'ankiInvoke',
            ankiPayload: payload,
            hosts
        });
        if (!result) throw new Error('Background không phản hồi');
        if (!result.success) throw new Error(result.error || 'Background error');
        return result.data;
    } catch (bgErr) {
        throw new Error('Không kết nối được AnkiConnect' + (lastError ? ': ' + lastError.message : ''));
    }
}

function blobToBase64Plain(blob) {
    return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result.split(',')[1]);
        r.onerror = reject;
        r.readAsDataURL(blob);
    });
}

// Fetch helpers with simple caching
async function getAnkiDecksCached() {
    if (__ankiCache.decks) return __ankiCache.decks;
    const decks = await ankiInvoke('deckNames');
    __ankiCache.decks = decks;
    return decks;
}

async function getAnkiModelsCached() {
    if (__ankiCache.models) return __ankiCache.models;
    const models = await ankiInvoke('modelNames');
    __ankiCache.models = models;
    return models;
}

async function getModelFieldsCached(modelName) {
    if (__ankiCache.fieldsByModel.has(modelName)) return __ankiCache.fieldsByModel.get(modelName);
    const fields = await ankiInvoke('modelFieldNames', { modelName });
    __ankiCache.fieldsByModel.set(modelName, fields);
    return fields;
}

// Build UI overlay for entering custom field values before sending
async function promptCustomFieldsIfNeeded(modelName, fieldSources, customDefaults = {}) {
    const modelFields = await getModelFieldsCached(modelName);
    const customFields = modelFields.filter(f => (fieldSources?.[f] || '').toLowerCase() === 'custom');
    if (!customFields.length) return null; // nothing to prompt for this model

    // Create lightweight modal with CSS isolation
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed!important;inset:0!important;background:rgba(0,0,0,.55)!important;z-index:999999999!important;display:flex!important;align-items:center!important;justify-content:center!important;box-sizing:border-box!important;margin:0!important;padding:0!important;text-align:left!important;direction:ltr!important;';
    const modal = document.createElement('div');
    modal.style.cssText = 'all:initial!important;display:block!important;position:relative!important;width:min(520px,92vw)!important;max-width:520px!important;max-height:80vh!important;overflow:auto!important;background:#111!important;color:#eee!important;border:1px solid #444!important;border-radius:10px!important;box-shadow:0 8px 30px rgba(0,0,0,.6)!important;padding:14px!important;margin:0!important;font-family:system-ui,Arial,sans-serif!important;font-size:13px!important;line-height:1.5!important;text-align:left!important;direction:ltr!important;box-sizing:border-box!important;';
    modal.innerHTML = `
        <div style="all:initial!important;display:flex!important;justify-content:space-between!important;align-items:center!important;margin:0 0 8px 0!important;padding:0!important;box-sizing:border-box!important;text-align:left!important;direction:ltr!important;">
            <div style="all:initial!important;display:block!important;font-weight:600!important;font-size:14px!important;color:#eee!important;margin:0!important;padding:0!important;font-family:system-ui,Arial,sans-serif!important;line-height:1.5!important;text-align:left!important;box-sizing:border-box!important;">Điền giá trị cho các field (custom)</div>
            <button id="cheemsub-cf-close" style="all:initial!important;display:inline-block!important;background:#333!important;color:#eee!important;border:none!important;border-radius:6px!important;padding:6px 10px!important;cursor:pointer!important;font-family:system-ui,Arial,sans-serif!important;font-size:13px!important;margin:0!important;text-align:center!important;box-sizing:border-box!important;">✕</button>
        </div>
        <div style="all:initial!important;display:block!important;color:#bbb!important;margin:0 0 8px 0!important;padding:0!important;font-family:system-ui,Arial,sans-serif!important;font-size:13px!important;line-height:1.5!important;text-align:left!important;box-sizing:border-box!important;">Model: <code style="all:initial!important;display:inline!important;background:#222!important;color:#fff!important;padding:2px 4px!important;border-radius:3px!important;font-family:monospace!important;font-size:12px!important;margin:0!important;box-sizing:border-box!important;">${modelName}</code></div>
        <form id="cheemsub-cf-form" style="all:initial!important;display:flex!important;flex-direction:column!important;gap:10px!important;margin:0!important;padding:0!important;box-sizing:border-box!important;text-align:left!important;direction:ltr!important;">
            ${customFields.map(fn => `
                <label style="all:initial!important;display:flex!important;flex-direction:column!important;gap:6px!important;margin:0!important;padding:0!important;box-sizing:border-box!important;text-align:left!important;direction:ltr!important;">
                    <span style="all:initial!important;display:block!important;color:#ccc!important;font-family:system-ui,Arial,sans-serif!important;font-size:13px!important;font-weight:500!important;margin:0!important;padding:0!important;line-height:1.5!important;text-align:left!important;box-sizing:border-box!important;">${fn}</span>
                    <textarea name="${fn}" rows="2" style="all:initial!important;display:block!important;width:100%!important;resize:vertical!important;background:#171717!important;border:1px solid #333!important;color:#eee!important;border-radius:6px!important;padding:8px!important;margin:0!important;font-family:system-ui,Arial,sans-serif!important;font-size:13px!important;line-height:1.5!important;box-sizing:border-box!important;text-align:left!important;direction:ltr!important;outline:none!important;"></textarea>
                </label>
            `).join('')}
            <div style="all:initial!important;display:flex!important;gap:8px!important;margin:6px 0 0 0!important;padding:0!important;box-sizing:border-box!important;text-align:left!important;direction:ltr!important;">
                <button type="submit" style="all:initial!important;display:inline-block!important;flex:1!important;background:#2d6cdf!important;border:none!important;color:#fff!important;padding:8px 10px!important;border-radius:6px!important;cursor:pointer!important;font-family:system-ui,Arial,sans-serif!important;font-size:13px!important;font-weight:500!important;text-align:center!important;margin:0!important;box-sizing:border-box!important;outline:none!important;">Gửi</button>
                <button type="button" id="cheemsub-cf-cancel" style="all:initial!important;display:inline-block!important;background:#444!important;border:none!important;color:#ccc!important;padding:8px 10px!important;border-radius:6px!important;cursor:pointer!important;font-family:system-ui,Arial,sans-serif!important;font-size:13px!important;font-weight:500!important;text-align:center!important;margin:0!important;box-sizing:border-box!important;outline:none!important;">Hủy</button>
            </div>
        </form>
    `;
    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    // Prefill defaults
    const form = modal.querySelector('#cheemsub-cf-form');
    customFields.forEach(fn => {
        const el = form.elements?.[fn];
        if (el && customDefaults && typeof customDefaults[fn] === 'string') el.value = customDefaults[fn];
    });

    return new Promise((resolve) => {
        const cleanup = (result) => { try { overlay.remove(); } catch(_){} resolve(result); };
        // undefined => user canceled; null reserved for "no custom needed"
        modal.querySelector('#cheemsub-cf-close').onclick = () => cleanup(undefined);
        modal.querySelector('#cheemsub-cf-cancel').onclick = () => cleanup(undefined);
        form.onsubmit = (e) => {
            e.preventDefault();
            const data = {};
            customFields.forEach(fn => {
                const el = form.elements?.[fn];
                data[fn] = (el?.value || '').trim();
            });
            cleanup(data);
        };
        
        // Prevent keydown events from bubbling up to document to avoid triggering global shortcuts
        modal.addEventListener('keydown', (e) => {
            e.stopPropagation();
        });
    });
}

async function sendCurrentSentenceAndVideoToAnki() {
    try {
        const cfg = loadCheemsubAnkiConfig();
        if (!cfg) throw new Error('Không load được cấu hình Anki');
        if (!cfg.deckName || !cfg.modelName) throw new Error('Thiếu deck/model');

        // Lấy plain/html của toàn bộ câu trong khoảng loop; fallback sang câu hiện tại nếu chưa đặt loop
        const subsArray = window.cheemsubSubsArray || null;
        let htmlSentence = '';
        let plainSentence = '';
        if (typeof buildLoopSubtitlesTexts === 'function') {
            const loopTexts = buildLoopSubtitlesTexts(subsArray);
            if (loopTexts && (loopTexts.plain || loopTexts.html)) {
                htmlSentence = (loopTexts.html || '').trim();
                plainSentence = (loopTexts.plain || '').trim();
            }
        }
        if (!htmlSentence && !plainSentence) {
            // fallback: dùng phụ đề hiện tại
            let tmp = '';
            if (window.currentActiveSubtitle && window.currentActiveSubtitle.html) tmp = window.currentActiveSubtitle.html;
            else if (window.activeSubtitleTextHTML) tmp = window.activeSubtitleTextHTML;
            else if (window.currentActiveSubtitle && window.currentActiveSubtitle.text) tmp = window.currentActiveSubtitle.text;
            tmp = tmp || '(empty)';
            htmlSentence = tmp;
            plainSentence = tmp
                .replace(/<rt[^>]*>.*?<\/rt>/g, '')
                .replace(/<ruby[^>]*>|<\/ruby>|<rp[^>]*>.*?<\/rp>/g, '')
                .replace(/<[^>]+>/g, '')
                .trim();
        }

        // Video: cần bản ghi hiện tại
        const recId = window.currentRecordingId || window.lastSavedRecordingId;
        if (!recId) throw new Error('Chưa có video đã ghi');
        const recording = await loadRecording(recId);
        if (!recording || !recording.videoData) throw new Error('Không tìm thấy dữ liệu video');
        if (recording.videoData.size > 20 * 1024 * 1024) {
            showNotification('Video quá lớn (>20MB). Hãy cắt ngắn hơn.', 'error');
            return;
        }

        // Upload media vào Anki
        const filename = `cheemsub_${Date.now()}.mp4`;
        const base64Data = await blobToBase64Plain(recording.videoData);
        await ankiInvoke('storeMediaFile', { filename, data: base64Data });

        // Build fields based on mapping in cfg.fieldSources
        const fieldSources = cfg.fieldSources || {};
        const modelFields = await getModelFieldsCached(cfg.modelName);
        const fields = {};
        // Collect custom values first if any
        const customValues = await promptCustomFieldsIfNeeded(cfg.modelName, fieldSources, cfg.customDefaults || {});
        if (customValues === undefined) { // user cancelled the prompt
            showNotification('Đã hủy gửi Anki', 'info');
            return;
        }
        for (const f of modelFields) {
            const src = (fieldSources[f] || '').toLowerCase();
            if (!src) continue;
            if (src === 'sentence') fields[f] = plainSentence;
            else if (src === 'furigana' || src === 'sentence furigana') fields[f] = htmlSentence;
            else if (src === 'video') fields[f] = `[sound:${filename}]`;
            else if (src === 'custom') fields[f] = (customValues && typeof customValues[f] === 'string') ? customValues[f] : '';
        }

        const note = {
            deckName: cfg.deckName,
            modelName: cfg.modelName,
            fields,
            tags: cfg.tags || ['cheemsub']
        };
        await ankiInvoke('addNote', { note });
        showNotification('Đã gửi vào Anki ✔', 'success');
    } catch (err) {
        console.error('Anki send error', err);
        showNotification('Lỗi Anki: ' + err.message, 'error');
    }
}

// Panel hiển thị trạng thái kết nối AnkiConnect (double click nút 📀)
async function toggleAnkiStatusPanel() {
    let panel = document.getElementById('cheemsub-anki-status');
    if (panel) {
        // toggle visibility
        if (panel.style.display === 'none') panel.style.display = 'block'; else { panel.style.display = 'none'; }
        return;
    }
    panel = document.createElement('div');
    panel.id = 'cheemsub-anki-status';
    panel.style.cssText = `position:fixed;top:70px;right:12px;z-index:999999999;background:#111;color:#eee;font-family:Arial,system-ui,sans-serif;min-width:300px;max-width:380px;border:1px solid #444;border-radius:8px;box-shadow:0 4px 14px rgba(0,0,0,.5);padding:12px;font-size:13px;line-height:1.4;`;
    panel.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
        <strong style="font-size:14px;">AnkiConnect</strong>
        <button id="cheemsub-anki-close" style="background:#333;color:#eee;border:none;border-radius:4px;padding:2px 6px;cursor:pointer;font-size:12px;">×</button>
    </div>
    <div id="cheemsub-anki-body" style="max-height:360px;overflow:auto;">Đang kiểm tra...</div>
    <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;">
        <button id="cheemsub-anki-refresh" style="flex:1;background:#2d6cdf;border:none;color:#fff;padding:6px 8px;border-radius:4px;cursor:pointer;font-size:12px;">Refresh</button>
        <button id="cheemsub-anki-hide" style="background:#444;border:none;color:#ccc;padding:6px 8px;border-radius:4px;cursor:pointer;font-size:12px;">Hide</button>
        <button id="cheemsub-anki-testsend" style="background:#22a06b;border:none;color:#fff;padding:6px 8px;border-radius:4px;cursor:pointer;font-size:12px;">Gửi thử</button>
    </div>`;
    document.body.appendChild(panel);
    const body = panel.querySelector('#cheemsub-anki-body');
    const closeBtn = panel.querySelector('#cheemsub-anki-close');
    const hideBtn = panel.querySelector('#cheemsub-anki-hide');
    const refreshBtn = panel.querySelector('#cheemsub-anki-refresh');
    closeBtn.onclick = () => panel.remove();
    hideBtn.onclick = () => panel.style.display='none';
    refreshBtn.onclick = () => loadStatus();
    panel.querySelector('#cheemsub-anki-testsend').onclick = () => sendCurrentSentenceAndVideoToAnki();

    async function loadStatus() {
        body.textContent = 'Đang kết nối...';
        try {
            const version = await ankiInvoke('version');
            const decks = await getAnkiDecksCached();
            const models = await getAnkiModelsCached();
            const cfg = loadCheemsubAnkiConfig();
            const fields = cfg.modelName ? await getModelFieldsCached(cfg.modelName) : [];
            const fieldSrc = cfg.fieldSources || {};

            const deckOptions = decks.map(d=>`<option ${cfg.deckName===d?'selected':''}>${d}</option>`).join('');
            const modelOptions = models.map(m=>`<option ${cfg.modelName===m?'selected':''}>${m}</option>`).join('');
            const sourceOptions = ['sentence','furigana','video','custom'];

            body.innerHTML = `
                <div style="margin-bottom:8px;">Version: <span style="color:#6cc070">${version}</span></div>
                <div style="display:flex;flex-direction:column;gap:8px;background:#0e0e0e;border:1px solid #2b2b2b;padding:8px;border-radius:8px;">
                    <label style="display:flex;flex-direction:column;gap:4px;">
                        <span style="color:#bbb">Deck</span>
                        <select id="cheemsub-deck" style="background:#171717;border:1px solid #333;color:#eee;border-radius:6px;padding:6px;">${deckOptions}</select>
                    </label>
                    <label style="display:flex;flex-direction:column;gap:4px;">
                        <span style="color:#bbb">Model</span>
                        <select id="cheemsub-model" style="background:#171717;border:1px solid #333;color:#eee;border-radius:6px;padding:6px;">${modelOptions}</select>
                    </label>
                    <div id="cheemsub-fields-wrap" style="margin-top:4px;">
                        ${fields.length ? `<div style=\"margin-bottom:6px;color:#bbb\">Field mapping</div>` : `<div style=\"color:#888\">Chọn model để load fields</div>`}
                        <div style="display:flex;flex-direction:column;gap:6px;">
                            ${fields.map(fn=>{
                                const sel = sourceOptions.map(s=>`<option value="${s}" ${((fieldSrc[fn]||'')===s)?'selected':''}>${s}</option>`).join('');
                                return `<div style=\"display:flex;align-items:center;gap:6px\">
                                    <code style=\"min-width:160px;display:inline-block;background:#1a1a1a;border:1px solid #2a2a2a;padding:2px 6px;border-radius:6px\">${fn}</code>
                                    <select data-field="${fn}" class="cheemsub-field-src" style=\"flex:1;background:#171717;border:1px solid #333;color:#eee;border-radius:6px;padding:6px;\">${sel}</select>
                                </div>`
                            }).join('')}
                        </div>
                        <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;">
                            <button id="cheemsub-savecfg" style="background:#2d6cdf;border:none;color:#fff;padding:6px 10px;border-radius:6px;cursor:pointer;">Lưu cấu hình</button>
                            <button id="cheemsub-reloadfields" style="background:#444;border:none;color:#ccc;padding:6px 10px;border-radius:6px;cursor:pointer;">Reload fields</button>
                        </div>
                    </div>
                </div>
            `;

            // Wire events
            const deckSel = body.querySelector('#cheemsub-deck');
            const modelSel = body.querySelector('#cheemsub-model');
            deckSel.onchange = () => { const n = loadCheemsubAnkiConfig(); n.deckName = deckSel.value; saveCheemsubAnkiConfig(n); };
            modelSel.onchange = async () => {
                const n = loadCheemsubAnkiConfig();
                n.modelName = modelSel.value;
                saveCheemsubAnkiConfig(n);
                // refresh fields for new model
                __ankiCache.fieldsByModel.delete(modelSel.value);
                await loadStatus();
            };
            body.querySelector('#cheemsub-savecfg').onclick = () => {
                const n = loadCheemsubAnkiConfig();
                n.deckName = deckSel.value; n.modelName = modelSel.value;
                const srcMap = {...(n.fieldSources||{})};
                body.querySelectorAll('select.cheemsub-field-src').forEach(sel=>{
                    const fname = sel.getAttribute('data-field');
                    srcMap[fname] = sel.value;
                });
                n.fieldSources = srcMap;
                saveCheemsubAnkiConfig(n);
                showNotification('Đã lưu cấu hình Anki', 'success');
            };
            body.querySelector('#cheemsub-reloadfields').onclick = async () => {
                __ankiCache.fieldsByModel.delete(modelSel.value);
                await loadStatus();
            };

        } catch(err) {
            body.innerHTML = `<div style="color:#ff6b6b;">Lỗi: ${err.message}</div><div>1. Mở Anki<br>2. Cài AnkiConnect<br>3. Cho phép truy cập 127.0.0.1:8765</div>`;
        }
    }
    loadStatus();
}

// Inject button under bookmark button
function initCheemsubAnkiIntegration() {
    try {
        // Avoid duplicate
        if (document.getElementById('cheemsub-anki-btn')) return;
        const bookmarkBtn = document.getElementById('bookmarkBtn');
        if (!bookmarkBtn) { setTimeout(initCheemsubAnkiIntegration, 1000); return; }

        const btn = document.createElement('button');
        btn.id = 'cheemsub-anki-btn';
        btn.textContent = '📀';
        btn.title = 'Gửi câu + video vào Anki';
        btn.style.cssText = 'display:block;width:40px;height:40px;background:transparent;border:none;font-size:22px;cursor:pointer;filter:drop-shadow(0 0 2px #000);transition:transform .15s';
        btn.onmouseenter = ()=> btn.style.transform='scale(1.15)';
        btn.onmouseleave = ()=> btn.style.transform='scale(1)';
        btn.onclick = () => {
            sendCurrentSentenceAndVideoToAnki();
        };

        // Insert after bookmarkBtn (below)
        bookmarkBtn.parentElement.insertBefore(btn, bookmarkBtn.nextSibling);
    } catch(e) {
        console.warn('Failed to inject Anki button', e);
    }
}

console.log('CHEEMSUB Content Script loaded with Video Flashcard support! 🎬✨');