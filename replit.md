# Cheemsubs Extension

## Overview

This is a Chrome browser extension that displays SRT subtitle files on any video with advanced playback controls. The extension provides a popup interface for file selection and automatically displays subtitles on video elements found on web pages. Originally converted from a bookmark script to a full Chrome extension.

## Recent Changes (Updated: July 16, 2025)

### ✅ Enhanced Flashcard System with Image Capture
- **Added Image Capture Feature**: Each vocabulary note now has a screenshot button (📸) alongside the audio button
- **Automatic Screen Capture**: Uses html2canvas library to capture current page content
- **Local Storage**: Images are automatically downloaded and user is instructed to move them to `D:\cheemsub images\` folder
- **Fallback Display**: When no video/audio is available, flashcards now display saved screenshots instead of empty placeholders
- **Image Viewer**: Click on screenshot in flashcards to view full-size image with metadata
- **Improved UX**: Added loading states, error handling, and visual feedback for image operations

### Technical Implementation
- **New Functions Added**:
  - `saveImageData()`, `getImageData()` - Image data persistence
  - `captureCurrentScreen()` - Screen capture using html2canvas
  - `createImageButton()` - UI component for image capture/viewing
  - `captureImageForNote()`, `viewImageForNote()` - Image management functions
- **Enhanced Flashcard Display**: Modified `renderFlashcardContent()` to prioritize image display when video unavailable
- **Updated Note Table**: Audio column now contains both audio and image buttons side-by-side
- **Auto-download**: Images are saved as `cheemsub-{noteId}-{timestamp}.jpg` format

## User Preferences

Preferred communication style: Simple, everyday language.
UI Design: Clean, minimalist interface without colorful themes. Prefer using flashcard.png as background with content displayed directly on the image without overlay backgrounds.

## Recent Changes

### Icon Replacement (July 19, 2025)
- Replaced emoji-based buttons with PNG icons from stickers folder:
  - Custom shortcuts button: now uses `shortcut button.png`
  - Cache history button: now uses `cache history.png` 
  - Copy button: now uses `copy.png`
  - Flashcard List button: now uses `list.png` (icon-only, 44x44px, 28px icon)
  - Previous flashcard button: now uses `previous card.png` (icon-only, 44x44px, 28px icon)
  - Next flashcard button: now uses `next card.png` (icon-only, 44x44px, 28px icon)
  - Edit flashcard button: now uses `edit.png` (icon-only, 44x44px, 28px icon)
- All control buttons now consistently use PNG images for better visual consistency
- Fixed controlsBox visibility issue in fullscreen simulation mode
- Fixed edit button reverting to text after save operation - now maintains PNG icon with visual state changes
- CRITICAL FIX: Corrected controlsBox layout from horizontal to vertical arrangement for proper display in fullscreen mode
- Enhanced fullscreen mode controlsBox visibility with forced display properties and individual button visibility
- Replaced all emoji icons in shortcut settings with corresponding PNG images for consistency
User language: Vietnamese (Tiếng Việt)
Custom logo: Pixel art character design provided for extension icons

### Separate Screenshot and Upload Image Buttons (July 24, 2025)
- Added dedicated upload button (📁) next to screenshot button (🎬) in vocabulary table audio column
- Enhanced image management with source tracking:
  - Screenshot button: Creates images from video frames with source='screenshot'
  - Upload button: Allows file upload from computer with source='upload'
  - Each button operates independently - only the relevant button changes to view mode after success
- Improved image data structure:
  - Added `source` field to distinguish between 'screenshot' and 'upload' images
  - Added `filename` and `originalPath` for uploaded images to support Excel export/import
  - Added `fileSize`, `fileType` metadata for uploaded images
- Enhanced button management:
  - `createImageButton()`: Handles screenshot functionality
  - `createUploadButton()`: New function for upload functionality
  - `updateImageButtonsForNote()`: Updates both buttons independently based on image source
- Updated image viewer to display source information (screenshot vs upload)
- Expanded audio column width to accommodate both buttons (120px)

### Auto Download Excel Feature (July 24, 2025)
- **Automatic Excel Export**: System now automatically downloads Excel file when 5 new vocabulary words are saved
- **Smart Counter**: Tracks only manually added vocabulary (excludes imported data)
- **Intelligent Reset**: Counter resets when user performs manual import/export operations
- **User Control**: Feature can be disabled via localStorage setting (`cheemsubs_auto_download_excel`)
- **Implementation Details**:
  - Counter: `newVocabularyCount` tracks additions since last download/reset
  - Threshold: `AUTO_DOWNLOAD_THRESHOLD = 5` vocabulary words
  - Function: `autoDownloadExcelFile()` creates CSV with UTF-8 BOM for Excel compatibility
  - Filename format: `CheemsUbs_Vocabulary_YYYYMMDDTHHMMSS.csv` with timestamp
- **Counter Management**:
  - Increments on `addVocabularyNote()` calls (manual additions)
  - Resets on manual export via `exportToExcel()`
  - Resets on data import via `handleImportExcel()`
  - Reset function: `resetVocabularyCounter()` for manual control
- **File Format**: CSV with proper comma/quote escaping, sequential STT numbering, audio timestamp preservation
- **User Feedback**: Success notification shows when auto-download completes with counter reset

### Loop Audio Button Performance Optimization (July 24, 2025)
- **Problem Solved**: Eliminated vocabulary table re-rendering when loop button is clicked
- **Performance Improvement**: Replaced full table render with selective audio button updates only
- **User Experience**: Maintains textarea focus, scroll position, and event listeners during loop operations
- **Technical Changes**:
  - Replaced `debouncedRenderTable()` with `debouncedUpdateAudioButtons()` in loop button handler
  - Reduced debounce timeout from 100ms to 50ms for faster audio button response
  - Function `updateAllAudioButtons()` only updates audio button states without DOM reconstruction
- **Audio Button State Logic**:
  - Grey (disabled): No loop active → 💾 button disabled
  - Green (ready): Loop active, not saved → 💾 button ready to save  
  - Blue (saved): Audio data saved → ▶️ button ready to play
- **Benefits**: Significantly improved performance, no interruption to user workflow, preserved all existing functionality

### Storage Management Interface with Thumbnails (July 25, 2025)
- **Video Thumbnails**: Added video preview thumbnails (60x40px) to storage management interface
- **Enhanced Visual Identification**: Both videos and images now display thumbnails for easy identification
- **Smart Thumbnail Generation**: Videos automatically seek to 30% duration for representative frames
- **Memory Management**: Proper object URL lifecycle management to prevent memory leaks
- **Technical Implementation**:
  - `loadVideoThumbnails()`: Loads blob data from IndexedDB for thumbnail display
  - `cleanupVideoThumbnails()`: Automatic cleanup when modal closes
  - Support for both temporary recordings and permanent video storage
  - Duration overlay on video thumbnails for quick reference
  - Fallback to icon display for corrupted or missing video data
- **Debug Logging**: Comprehensive logging for troubleshooting thumbnail loading issues

### Enhanced Screenshot Storage System (July 25, 2025)
- **Primary IndexedDB Storage**: Screenshot capture method now primarily saves to IndexedDB (`CheemsScreenshots` database)
- **Dedicated Storage Collection**: Created separate `screenshots` store with enhanced metadata
  - Indexed by noteId, timestamp, video time, and original URL
  - Stores video timing information (currentTime, duration) for context
  - Includes file size, page title, and source type metadata
- **User Preferences System**: Added screenshot storage preferences with `getScreenshotPreference()` and `setScreenshotPreference()`
- **Optional Local Download**: Local file download now configurable based on user preference (default: enabled)
- **Enhanced Success Notifications**: New notification system highlights IndexedDB as primary storage
- **Technical Implementation**:
  - `initScreenshotStorage()`: Creates dedicated IndexedDB with screenshots and preferences stores
  - `saveScreenshotToStorage()`: Enhanced screenshot persistence with comprehensive metadata
  - `getScreenshotsForNote()`: Efficient retrieval of all screenshots for a specific note
  - `deleteScreenshot()`: Screenshot management functionality
  - `showScreenshotSuccessNotification()`: Updated user feedback emphasizing IndexedDB storage
- **Better Organization**: Screenshots organized by note and easily retrievable with video timing context
- **Backward Compatibility**: Maintains existing screenshot functionality while enhancing storage system

### Video Recording Bug Fixes (July 25, 2025)
- **Fixed Video Button State Detection**: Corrected the logic in `updateVideoButtonForNote()` and `createVideoButton()` functions to properly detect when recording is completed
  - Updated background color checking from `rgb(76, 175, 80)` to include `rgba(0, 200, 0, 0.8)` which is the actual color used by the record button
  - Added multiple fallback checks including title text "Xem video đã ghi"
- **Enhanced Recording ID Management**: 
  - Fixed `window.currentRecordingId` global variable setting in recording completion callback
  - Updated `setCurrentRecordingId()` function to trigger `updateAllVideoButtons()` when recording completes
- **Added saveVideoFromRecord Function**: Created function to save video from completed recording to vocabulary notes
  - Loads recording data from IndexedDB using current recording ID
  - Creates proper video data structure with blob, timing, and metadata
  - Updates video button state after successful save
- **Improved Recording Completion Flow**:
  - Recording completion now properly sets both local and global recording ID variables
  - Automatic update of all video buttons in vocabulary table when recording state changes
  - Better error handling and user notifications during video save process

The video recording feature should now work properly:
1. Complete loop setup → Record button turns red
2. Click record → Recording starts, button shows recording state  
3. Recording completes → Record button turns green, video buttons in table turn green (💾 save icons)
4. Click green video button → Saves video to that vocabulary entry, button turns blue (▶️ play icon)

### Flashcard Video/Image Priority System (July 25, 2025)
- **Implemented Priority-Based Display**: Updated `renderFlashcardContent()` function to prioritize visual content in flashcards
- **Three-Tier Priority System**:
  1. **Priority 1 - Recorded Videos**: Recorded videos from extension recording feature can play regardless of current URL
     - Uses blob data stored in vocabulary notes with `getVideoData()` function
     - Displays with red "🔴 Recorded Video" label
     - Full video controls with object-fit: contain
  2. **Priority 2 - Timestamp Videos**: Videos requiring same URL for timestamp-based playback
     - Uses audio data with timestamp synchronization on main video
     - Only shows when on same URL as saved timestamp
     - Canvas-based preview with live synchronization
  3. **Priority 3 - Image Fallback**: Screenshot images when no video content is available
     - Uses `getImageData()` function to load saved screenshots
     - Displays with blue "📸 Image Fallback" label
     - Includes timestamp and zoom functionality
- **Technical Implementation**:
  - Added `videoData` check before `audioData` check in flashcard rendering
  - Recorded videos use `URL.createObjectURL()` for blob playback
  - Proper cleanup with `window.flashcardVideoCleanup` for URL object disposal
  - Consistent column content display across all three priority types
- **User Experience**: Flashcards now automatically display the best available visual content without user intervention
- **Enhanced Video Playback**: Added comprehensive error handling for recorded video playback in flashcards
  - Multiple video data structure support (blob, videoData, base64)
  - Loading timeout protection and error fallback messages
  - Proper video element attributes (preload, muted, playsinline)
  - Automatic cleanup of video URL objects to prevent memory leaks
  - Debug logging for troubleshooting video loading issues

## System Architecture

### Frontend Architecture
- **Chrome Extension Popup**: Single-page application with HTML, CSS, and vanilla JavaScript for file selection
- **Content Script**: Injected into all web pages to handle subtitle display and video interaction
- **UI Components**: File upload interface, subtitle display overlay, playback controls, and settings panel
- **Event-Driven Design**: Uses DOM event listeners for user interactions and video synchronization

### Backend Architecture
- **Service Worker**: Chrome extension background script (`background.js`) handles extension lifecycle and message passing
- **Content Script Injection**: Runs on all web pages to detect videos and display subtitles
- **Client-Side Processing**: All subtitle parsing and display logic runs in the browser context
- **No Server Dependencies**: Fully client-side application with no external server requirements

## Key Components

### 1. Manifest Configuration (`manifest.json`)
- **Purpose**: Defines extension permissions, popup interface, and service worker
- **Permissions**: `activeTab` and `storage` for basic functionality
- **Architecture Decision**: Manifest V3 compliance for modern Chrome extension standards

### 2. Background Service Worker (`background.js`)
- **Purpose**: Handles extension lifecycle events and inter-script communication
- **Features**: Installation logging, message passing, and storage change monitoring
- **Architecture Decision**: Minimal background processing to conserve resources

### 3. Popup Interface (`popup.html`, `popup.css`)
- **Purpose**: Main user interface for file selection and conversion
- **Design**: Clean, modern UI with drag-and-drop support
- **Architecture Decision**: Inline popup design for quick access and minimal footprint

### 4. Subtitle Player Logic (`popup.js`)
- **Purpose**: Handles file selection and communication with content script
- **Pattern**: Class-based structure with event-driven methods
- **Architecture Decision**: Client-side processing for privacy and performance

### 5. Content Script (`content.js`)
- **Purpose**: Handles subtitle display, video synchronization, and user interaction
- **Features**: Text selection, copy functionality, furigana extension compatibility
- **Architecture Decision**: Injected into all pages for universal video support

## Data Flow

1. **File Selection**: User selects SRT files via file input or drag-and-drop
2. **Format Selection**: User chooses output format (VTT, SRT, ASS, JSON)
3. **Conversion**: JavaScript processes files client-side using parsing algorithms
4. **Download**: Converted files are generated and downloaded to user's device
5. **Status Updates**: Real-time feedback provided through status messages

## External Dependencies

### Chrome Extension APIs
- **chrome.runtime**: For extension lifecycle and message passing
- **chrome.action**: For popup interface and icon click handling
- **chrome.storage**: For potential settings persistence

### Browser APIs
- **File API**: For reading uploaded SRT files
- **Drag and Drop API**: For enhanced file selection UX
- **DOM APIs**: For UI manipulation and event handling

### No External Libraries
- Pure vanilla JavaScript implementation
- No third-party dependencies or CDN resources
- Self-contained conversion algorithms

## Deployment Strategy

### Chrome Web Store Distribution
- **Package Format**: ZIP file containing all extension files
- **Icon Assets**: SVG icons in multiple sizes (16px, 48px, 128px)
- **Content Security Policy**: Restrictive CSP for security compliance

### Development Workflow
- **Local Testing**: Load unpacked extension in Chrome developer mode
- **File Structure**: Flat directory structure for simplicity
- **Asset Management**: Icons stored in dedicated icons directory

### Security Considerations
- **Content Security Policy**: Prevents inline scripts and external resource loading
- **Limited Permissions**: Minimal permission set for required functionality
- **Client-Side Processing**: No data transmission to external servers

## Implementation Notes

### Subtitle Display Features
- **Input Formats**: SRT subtitle files (.srt, .txt)
- **Font Support**: Sans-serif, Serif, Monospace, Kosugi Maru, Adobe Kaiti, Adobe Fangsong
- **Text Selection**: Smart text selection that excludes ruby/furigana elements
- **Copy Functionality**: Clean text copying without ruby annotation

### User Experience
- **Text Selection**: Double-click to select all subtitle text (excluding furigana)
- **Copy Support**: Ctrl+C or right-click context menu for copying
- **Furigana Compatibility**: Ruby elements are excluded from text selection and copying
- **Video Controls**: Play/pause, sync, font settings, and positioning controls

### Code Organization
- **Separation of Concerns**: Distinct files for background, popup, and styling
- **Event-Driven Architecture**: Clean separation between UI and processing logic
- **Text Processing**: Helper functions for clean text extraction without ruby elements

### Recent Changes (2025-01-14)
- Added Adobe Kaiti and Adobe Fangsong fonts to font selection options
- Implemented text selection and copy functionality that excludes ruby elements (furigana)
- Added CSS styling to prevent selection of ruby text elements
- Created helper functions `selectTextWithoutRuby()` and `copyTextWithoutRuby()` for clean text handling

### Recent Changes (2025-01-15)
- **Fixed copy button visibility in theater/fullscreen mode**: The copy button (📋) now properly remains visible when the theater mode button (🙌) is activated
- Improved fullscreen mode handling for all 6 control buttons (👁️, 🙌, ⏸️, ↩️, 🔁, 📋)
- Enhanced button management to ensure all control buttons work together in different viewing modes
- Updated theater mode toggle to exclude copy button from being hidden

### Recent Changes (2025-07-18)
- **Added Custom Shortcuts System**: Implemented comprehensive keyboard shortcut customization
- **Shortcut Configuration Panel**: Added ⌨️ button to horizontal control bar for easy access
- **Conflict Detection**: Automatic detection and prevention of duplicate key assignments
- **Visual Feedback**: Real-time feedback during shortcut configuration with color coding
- **Default Shortcuts**: Comprehensive set including Space (play/pause), Arrow keys (navigation), V (toggle), L (loop), C (copy), N (notes), H (cache), S (settings), F (video top)
- **Smart Input Handling**: Shortcuts disabled when typing in input fields or note tables
- **Persistent Storage**: Custom shortcuts saved to localStorage and restored across sessions
- **Test Framework**: Created test-shortcuts.html for comprehensive shortcut testing

### Recent Changes (2025-07-18)
- **Optimized Control Button Performance**: Fixed slow response issue (3-4 second delay) in right panel control buttons
  - Replaced individual event handlers with event delegation system for better performance
  - Added immediate visual feedback using requestAnimationFrame and opacity effects
  - Implemented optimized CSS with .cheemsubs-fast-btn class and passive event listeners
  - Centralized play/pause handling with synchronous button state updates
  - Removed setTimeout delays from event binding (100ms -> immediate setup)
  - Result: All control buttons now respond instantly with smooth visual feedback

### Recent Changes (2025-07-15)
- **Added draggable vocabulary note sheet**: Users can now drag the vocabulary table by clicking and holding the header area

### Recent Changes (2025-07-25)
- **Fixed Excel Import Deletion Bug**: Resolved issue where imported vocabulary entries from CSV/Excel files could not be deleted
  - **Root Cause**: ID format mismatch - Excel import generates numeric IDs (e.g., 1737773580123.456789) but parseInt() in delete functions loses decimal precision
  - **Solution**: Removed parseInt() from 4 critical locations in content.js:
    - Line 3312: Audio button ID handling in updateAllAudioButtons()
    - Line 7492: Delete button click handler in setupTableEventListeners()
    - Line 7528: Textarea input handler noteId processing
    - Line 7550: Textarea blur handler noteId processing
  - **Impact**: Excel imported data now has identical deletion behavior as manually created entries
  - **Technical Details**: Preserved original ID format by treating IDs as strings throughout the deletion pipeline instead of converting to numbers
  - **Additional Fix**: Updated all ID comparison functions to use String() conversion for consistent cache synchronization:
    - deleteVocabularyNote(): Filter notes with string comparison
    - batchUpdateVocabularyNotes(): FindIndex with string comparison
    - getAudioData(), getImageData(): Find notes with string comparison
    - saveAudioData(), saveImageData(): FindIndex with string comparison
    - saveFlashcardChanges(), fastRenderNoteTable(): Index finding with string comparison
  - **Cache Sync Fix**: Real-time cache now properly synchronizes when Excel imported data is deleted or updated
- **Implemented position persistence**: Note sheet position is automatically saved and restored each time the vocabulary table is opened
- **Repositioned close button**: Moved the close button (✕) to the left of the Reset button for better layout
- **Enhanced note sheet UI**: Added proper header with drag cursor indication and improved visual feedback during dragging
- **Added boundary checking**: Note sheet stays within screen bounds when dragged to prevent it from going off-screen
- **Reduced button spacing**: Removed large gap between loop button (🔁) and rewind 3s button (↩️) for better visual layout
- **Added hover pause functionality**: Video automatically pauses when mouse hovers over subtitle area and resumes when mouse leaves the subtitle area
- **Removed vocabulary notes header**: Replaced "Vocabulary Notes" title with compact drag handle to save space
- **Added column drag-and-drop**: Users can click and drag column items in the configuration section to reorder them
- **Enhanced column UI**: Added drag handle indicator (≡) and visual feedback during drag operations
- **Enhanced fullscreen mode**: Theater button (🙌) now automatically triggers F11 fullscreen mode to hide Chrome's address bar
- **Improved fullscreen handling**: Added ESC key detection to properly sync extension state when exiting fullscreen
- **Added vocabulary table resizing**: Users can now resize the vocabulary table by clicking and dragging the resize handles

### Recent Changes (July 25, 2025)
- **NEW: ZIP Export Format (Version 3.0)**: Complete redesign of export system to ZIP format with separated media files
- **Structured Export Organization**: 
  - `data.json` - Text data only (vocabulary, settings, configurations)
  - `images/` folder - All images as individual files with proper extensions
  - `videos/` folder - All videos as individual .webm files (original quality)
  - `manifest.json` - File mapping and statistics
  - `README.txt` - Human-readable export information
- **Optimal File Sizes**: Videos stored as original blobs (no base64 bloat), reducing total size by ~25%
- **Easy Verification**: Users can inspect individual media files directly in ZIP
- **Dual Format Support**: Import supports both new ZIP format and legacy JSON formats (v1.0, v2.0)
- **Enhanced Import Process**: Separate handlers for ZIP and JSON with appropriate progress notifications
- **Automatic Library Loading**: JSZip library loaded on-demand when needed
- **Comprehensive Error Recovery**: Robust error handling for corrupted ZIP files or missing components

### Recent Changes (July 23, 2025) 
- **Added Excel/CSV Import Feature**: New Import Excel button (📥) next to Export Excel button for importing vocabulary data
- **Complete Table Structure Replacement**: Import Excel replaces entire table structure (columns and data) to match Excel file format
- **Smart Column Handling**: 
  - STT column automatically added as first column (left-most)
  - Delete column automatically added as last column (right-most)  
  - Audio column detection with timestamp parsing for playback buttons
- **Audio Timestamp Processing**: Detects audio columns with timestamp format (start:end or start-end) and converts to playable audio buttons
- **CSV Parser with Quote Handling**: Robust CSV parsing that properly handles quotes, commas, and newlines in data
- **User Confirmation**: Clear confirmation dialog explaining that import will replace entire table structure
- **Error Handling**: Comprehensive error handling with detailed Vietnamese messages for import failures

### Recent Changes (July 17, 2025)
- **Fixed Cache Cross-Domain Issues**: Improved Chrome storage API error handling with Promise-based approach and robust fallback to localStorage
- **Added Cache Version Management**: Individual Load (📥) and Delete (🗑️) buttons for each cache version with confirmation dialogs
- **Enhanced Error Recovery**: Automatic fallback to localStorage when Chrome storage API fails or is unavailable
- **Improved User Experience**: Better confirmation dialogs, notifications, and error handling for cache operations
- **Real-time Sync Improvements**: More reliable vocabulary synchronization across different domains and websites
- **Fixed Real-time Cache Export Bug**: Real-time cache export now properly applies data from previous website to current vocabulary table instead of showing "cache version not found" error
- **Improved Export Logic**: Real-time cache export uses loadRealTimeVocab() to replace current vocabulary with real-time cached data from Chrome storage
- **Enhanced Selection Logic**: Better handling of real-time vs cached version selection with proper styling and button text updates
- **Added Auto Import Real-time Cache**: When loading subtitle files, extension automatically imports vocabulary from real-time cache (previous website data)
- **Smart Cache Integration**: Seamless vocabulary transfer between websites with auto-notification when real-time cache is imported
- **Implemented resize handles**: Added right, bottom, and corner resize handles for flexible table sizing
- **Size persistence**: Vocabulary table size is saved and restored between sessions
- **Improved button positioning**: Copy buttons (📋) now positioned in bottom-right corner of each cell, delete buttons (✕) moved to separate column outside the table
- **Enhanced table layout**: Added dedicated delete column with proper header, improved cell spacing and button visibility
- **Added Excel export functionality**: New "📊 Export Excel" button next to "Add New Row" button for exporting vocabulary data to CSV format
- **Smart CSV formatting**: Proper handling of commas, quotes, and newlines in exported data with UTF-8 BOM for Excel compatibility

### Recent Changes (2025-07-16) - Fixed Vocabulary Table Keyboard Interference
- **Fixed Vocabulary Table Input**: Resolved issue where comma (,) and period (.) keys caused page navigation while typing in vocabulary table
- **Added Event StopPropagation**: Prevented keyboard events from bubbling up to global handlers in vocabulary table textareas
- **Enhanced Input Field Detection**: Improved detection of note table elements to prevent keyboard conflicts with web page navigation
- **Blocked Navigation Keys**: Added special handling for note table elements to prevent unintended page navigation
- **Enhanced Video Quality**: Improved flashcard video preview with higher resolution (640x360), better frame rate (50ms intervals), and high-quality canvas rendering
- **Persistent Resize Position**: Flashcard content/video area resize handle position now saves automatically and restores on next use
- **Smart Media Display Logic**: For cards with different video URLs, screenshots now replace the video area in center (full size), not as small overlays
- **Clean Video Preview**: For cards with same video URL, only video preview is shown without image overlay for cleaner interface

### Recent Changes (2025-01-25) - Video Recording Integration with Loop System 🎬
- **Record Button Integration**: Added new record button next to loop button in vertical controls container
- **Canvas-Based Recording**: Implemented clean video area recording without UI elements using Canvas captureStream API
- **Loop-Record Workflow**: Seamless integration where users complete loop first, then record video of that loop segment
- **Visual State Management**: Record button changes color and icon based on state (inactive/ready/recording/recorded)
- **IndexedDB Integration**: Video recordings saved to local storage with metadata and automatic cleanup
- **Test Environment**: Created comprehensive test HTML file for validating recording functionality

**Button States:**
- Grey (inactive): Loop not completed yet, recording disabled
- Red (ready): Loop completed, ready to start recording
- Light red (recording): Currently recording video with stop functionality  
- Green (recorded): Recording completed, click to playback saved video

**Technical Implementation:**
- Integrated record button in `createImageBtn()` system using `stickers/screen.png`
- State synchronization between loop system and recording system via global functions
- Recording ID tracking for playback functionality with `window.setCurrentRecordingId()`
- Visual feedback with immediate opacity changes and background color transitions

### Previous Changes (2025-01-19) - PNG Icon Loading Optimization 🚀
- **Image Preloading System**: Implemented comprehensive preloading of all 20+ PNG control icons at script initialization
- **Image Caching Architecture**: Created Map-based caching system for instant icon access without redundant network requests
- **Click Debouncing**: Added 150ms click debouncing to prevent rapid-fire clicking issues that caused icon loading failures
- **Button Performance Enhancement**: Optimized button creation with hardware-accelerated CSS transitions and visual feedback
- **Cached URL System**: Replaced all chrome.runtime.getURL() calls with getCachedImageURL() for better performance
- **Visual Feedback**: Added smooth scale animations and opacity transitions for button interactions
- **Touch Optimization**: Enhanced touch device support with optimized event handling
- **Memory Efficiency**: Intelligent image cache prevents redundant loading while maintaining small memory footprint

**Technical Implementation:**
- 27 PNG icons preloaded on content script initialization
- Global debouncing system prevents double-clicks and rapid interactions
- Optimized createImageBtn() function with better event handling
- All control buttons (hide/show, fullscreen, play/pause, rewind, loop, copy, settings, subtitle positioning, vocabulary, flashcard controls) now use cached images
- Smooth visual feedback with transform: scale() and opacity transitions

**Result**: Extension now provides instant, reliable PNG icon display even with rapid button clicking, eliminating previous loading delays and missing icons.

### Additional Fixes Applied (2025-01-19):
- **Fixed Flashcard Button Icons**: Resolved template literal issue in flashcard window HTML that caused placeholder icons instead of actual PNG images
- **Enhanced Error Handling**: Added comprehensive error handling with automatic retry mechanisms for failed image loads
- **Smart Image Detection**: Created `fixButtonImages()` function that automatically detects and fixes broken images across all buttons
- **Real-time Monitoring**: Implemented automatic image checking every 3 seconds plus on-demand debugging tools
- **Comprehensive Testing**: Added `test-icons.html` for thorough testing of all PNG icons and extension functionality
- **Debug Console Logging**: Integrated debug functions that provide detailed image loading status and cache information

**Techniques Used:**
- Placeholder replacement system for safe HTML template rendering
- Automatic image retry with fallback URLs
- Global image scanning and repair with DOM mutation monitoring  
- Extension-wide error recovery for missing or corrupted image assets
- Performance monitoring with detailed console debugging

### Recent Changes (2025-01-16) - Performance & Keyboard Fixes
- **Fixed Keyboard Event Conflicts**: Added global keyboard event handler to prevent comma (,) and space from causing page reload/navigation
- **Enhanced Keyboard Navigation**: Arrow keys (Left/Right) now navigate flashcards, ESC closes flashcard windows
- **Context-Aware Key Handling**: Keyboard events only intercepted when subtitle/flashcard active, preserving normal typing in input fields
- **Optimized Video Performance**: Added throttled loop handlers (max 10fps) to prevent video lag and stuttering
- **Improved Audio System**: Separated manual loop state from automatic audio loops, added proper cleanup functions
- **Debounced Operations**: Flashcard rendering and audio button clicks now debounced to prevent rapid successive calls
- **Smooth Video Seeking**: Implemented requestAnimationFrame for smoother video positioning and fastSeek support
- **Memory Management**: Enhanced cleanup functions to prevent memory leaks and audio handler conflicts
- **Visual Feedback**: Added sync confirmation overlays for audio operations with optimized fade animations
- **Performance Monitoring**: All video operations now use optimized timing to prevent lag and ensure smooth playback
- **Compact Vocabulary Table**: Reduced default size from 800x600 to 600x450px, smaller padding, buttons, and font sizes for space efficiency
- **Enhanced Flashcard List**: Added dropdown column selectors in headers, green highlighting for rows with audio from current video, persistent column preferences
- **Index Column Added**: Vocabulary table now includes default STT (số thứ tự) column as first column, automatically numbered, cannot be edited or deleted

## CRITICAL FIX COMPLETED - IndexedDB Vocabulary Storage (21/07/2025)

### Problem Fixed:
- ❌ localStorage quota exceeded error: 'Setting the value of vocabularyNotes exceeded the quota'
- ❌ Screenshot functionality failing when vocabulary data >10MB
- ❌ Extension crash when saving large vocabulary datasets

### Minimal Solution Implemented:
- ✅ **vocabulary-indexeddb.js**: Simple IndexedDB wrapper ONLY for vocabulary notes
- ✅ **Automatic migration**: vocabularyNotes moved from localStorage to IndexedDB on extension load
- ✅ **Updated content.js**: 5 core vocabulary functions converted to async (loadVocabularyNotes, saveVocabularyNotes, addVocabularyNote, deleteVocabularyNote, resetAllNotes)
- ✅ **Everything else unchanged**: All other localStorage usage preserved
- ✅ **User notification**: Success message shown when migration completes

### Files Modified:
- vocabulary-indexeddb.js (NEW): IndexedDB storage for vocabulary only
- manifest.json: Added vocabulary-indexeddb.js to content_scripts
- content.js: Updated vocabulary functions to async + all their callers
- test-indexeddb-fix.html (NEW): Test page to verify the fix

### Result:
- Vocabulary notes now have unlimited storage capacity via IndexedDB
- Screenshot functionality restored - no more quota exceeded errors
- User data automatically migrated from localStorage without loss
- Extension performs normally with existing localStorage for other features
