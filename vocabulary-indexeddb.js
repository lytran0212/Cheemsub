// Vocabulary IndexedDB Storage - Minimal solution to fix localStorage quota exceeded
(function() {
    'use strict';
    
    const DB_NAME = 'CheemsUbsVocabulary';
    const DB_VERSION = 1;
    const STORE_NAME = 'vocabularyNotes';
    let db = null;

    // Initialize IndexedDB
    function initDB() {
        return new Promise((resolve, reject) => {
            if (db) {
                resolve(db);
                return;
            }
            
            const request = indexedDB.open(DB_NAME, DB_VERSION);
            
            request.onerror = () => reject(request.error);
            
            request.onsuccess = () => {
                db = request.result;
                resolve(db);
            };
            
            request.onupgradeneeded = (event) => {
                const database = event.target.result;
                if (!database.objectStoreNames.contains(STORE_NAME)) {
                    database.createObjectStore(STORE_NAME, { keyPath: 'id' });
                }
            };
        });
    }

    // Save vocabulary notes to IndexedDB
    window.saveVocabularyNotesToDB = async function(notes) {
        try {
            const database = await initDB();
            const transaction = database.transaction([STORE_NAME], 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            
            // Clear existing data and add new notes
            await new Promise((resolve, reject) => {
                const clearRequest = store.clear();
                clearRequest.onsuccess = () => resolve();
                clearRequest.onerror = () => reject(clearRequest.error);
            });
            
            // Add all notes
            for (const note of notes) {
                await new Promise((resolve, reject) => {
                    const addRequest = store.add(note);
                    addRequest.onsuccess = () => resolve();
                    addRequest.onerror = () => reject(addRequest.error);
                });
            }
            
            console.log('✅ Vocabulary notes saved to IndexedDB:', notes.length, 'items');
            return true;
        } catch (error) {
            console.error('❌ Error saving to IndexedDB:', error);
            return false;
        }
    };

    // Load vocabulary notes from IndexedDB
    window.loadVocabularyNotesFromDB = async function() {
        try {
            const database = await initDB();
            const transaction = database.transaction([STORE_NAME], 'readonly');
            const store = transaction.objectStore(STORE_NAME);
            
            return new Promise((resolve, reject) => {
                const request = store.getAll();
                request.onsuccess = () => {
                    const notes = request.result || [];
                    console.log('✅ Loaded from IndexedDB:', notes.length, 'vocabulary notes');
                    resolve(notes);
                };
                request.onerror = () => reject(request.error);
            });
        } catch (error) {
            console.error('❌ Error loading from IndexedDB:', error);
            return []; // Return empty array on error
        }
    };

    // One-time migration from localStorage to IndexedDB
    window.migrateVocabularyFromLocalStorage = async function() {
        try {
            const localData = localStorage.getItem('vocabularyNotes');
            if (!localData) {
                console.log('ℹ️ No vocabulary data in localStorage to migrate');
                return false;
            }

            const notes = JSON.parse(localData);
            if (!Array.isArray(notes) || notes.length === 0) {
                console.log('ℹ️ No vocabulary notes to migrate');
                return false;
            }

            console.log('🔄 Migrating', notes.length, 'vocabulary notes from localStorage to IndexedDB...');
            
            const success = await window.saveVocabularyNotesToDB(notes);
            if (success) {
                // Remove from localStorage after successful migration
                localStorage.removeItem('vocabularyNotes');
                console.log('🎉 Migration completed successfully! Removed from localStorage.');
                
                // Show user notification
                if (document.body) {
                    showNotification('✅ Đã khắc phục lỗi chụp ảnh! Dữ liệu từ vựng đã được tối ưu hóa.', 'success');
                }
                return true;
            } else {
                console.warn('⚠️ Migration failed, keeping data in localStorage');
                return false;
            }
        } catch (error) {
            console.error('❌ Migration error:', error);
            return false;
        }
    };

    // Show notification to user
    function showNotification(message, type = 'info') {
        const notification = document.createElement('div');
        notification.textContent = message;
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: ${type === 'success' ? '#4caf50' : '#2196f3'};
            color: white;
            padding: 12px 20px;
            border-radius: 6px;
            z-index: 999999999;
            font-family: Arial, sans-serif;
            font-size: 14px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.3);
            max-width: 300px;
        `;
        
        document.body.appendChild(notification);
        
        setTimeout(() => {
            if (document.body.contains(notification)) {
                notification.style.opacity = '0';
                notification.style.transition = 'opacity 0.3s ease';
                setTimeout(() => {
                    if (document.body.contains(notification)) {
                        document.body.removeChild(notification);
                    }
                }, 300);
            }
        }, 4000);
    }

    // Auto-run migration when page loads
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            setTimeout(window.migrateVocabularyFromLocalStorage, 1000);
        });
    } else {
        // DOM already ready
        setTimeout(window.migrateVocabularyFromLocalStorage, 1000);
    }

    console.log('🔧 Vocabulary IndexedDB storage initialized');
})();