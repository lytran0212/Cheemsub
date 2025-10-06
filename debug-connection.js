// Debug script for Chrome extension connection issues
// Paste this in console of any webpage to test extension connection

console.log('🔍 CheemsUbs Extension Debug Script');
console.log('=====================================');

// Test 1: Check if extension content script is loaded
console.log('1. Testing content script presence...');
if (typeof window.loadVocabularyNotes === 'function') {
    console.log('✅ Content script loaded - vocabulary functions available');
} else {
    console.log('❌ Content script NOT loaded - vocabulary functions missing');
}

// Test 2: Check IndexedDB functions
console.log('2. Testing IndexedDB functions...');
if (window.loadVocabularyNotesFromDB && window.saveVocabularyNotesToDB) {
    console.log('✅ IndexedDB functions available');
    
    // Test basic IndexedDB operation
    window.saveVocabularyNotesToDB([{id: 999, word: 'debug', meaning: 'test'}])
        .then(() => window.loadVocabularyNotesFromDB())
        .then(data => {
            console.log('✅ IndexedDB test successful, data:', data);
            return window.saveVocabularyNotesToDB([]); // cleanup
        })
        .then(() => console.log('✅ IndexedDB cleanup successful'))
        .catch(err => console.error('❌ IndexedDB test failed:', err));
} else {
    console.log('❌ IndexedDB functions NOT available');
}

// Test 3: Check video element
console.log('3. Testing video element...');
const video = document.querySelector('video');
if (video) {
    console.log('✅ Video element found:', video.src || 'no src');
} else {
    console.log('❌ No video element found on page');
}

// Test 4: Test message handling
console.log('4. Testing message handling...');
if (chrome && chrome.runtime) {
    console.log('✅ Chrome runtime available');
    
    // Test sending a ping message to content script
    try {
        chrome.runtime.sendMessage({action: 'ping'}, (response) => {
            if (chrome.runtime.lastError) {
                console.log('❌ Runtime error:', chrome.runtime.lastError.message);
            } else {
                console.log('✅ Ping response:', response);
            }
        });
    } catch (err) {
        console.log('❌ Message test failed:', err);
    }
} else {
    console.log('❌ Chrome runtime NOT available');
}

// Test 5: Check for common errors
console.log('5. Checking for common issues...');

// Check for localStorage quota
try {
    const testKey = 'debug_test_' + Date.now();
    localStorage.setItem(testKey, 'test');
    localStorage.removeItem(testKey);
    console.log('✅ localStorage working normally');
} catch (err) {
    console.log('❌ localStorage issue:', err.message);
    if (err.message.includes('quota') || err.message.includes('QUOTA')) {
        console.log('🔧 Recommendation: Use IndexedDB instead of localStorage');
    }
}

// Check for script errors
const errors = [];
window.addEventListener('error', (e) => {
    errors.push(e.message);
});

setTimeout(() => {
    if (errors.length > 0) {
        console.log('❌ JavaScript errors detected:', errors);
    } else {
        console.log('✅ No JavaScript errors detected');
    }
}, 1000);

console.log('=====================================');
console.log('Debug test completed. Check messages above.');
console.log('If you see connection errors, try:');
console.log('1. Reload this page');
console.log('2. Restart the extension');
console.log('3. Check extension permissions');