class SRTPlayer {
    constructor() {
        this.files = [];
        this.initializeEventListeners();
    }

    initializeEventListeners() {
        const fileInput = document.getElementById('srtFile');
        const loadBtn = document.getElementById('loadBtn');
        const clearBtn = document.getElementById('clearBtn');
        const fileLabel = document.querySelector('.file-label');

        fileInput.addEventListener('change', (e) => this.handleFileSelect(e));
        loadBtn.addEventListener('click', () => this.loadSubtitles());
        clearBtn.addEventListener('click', () => this.clearAll());

        // Drag and drop functionality
        fileLabel.addEventListener('dragover', (e) => {
            e.preventDefault();
            fileLabel.style.background = '#e3f2fd';
            fileLabel.style.borderColor = '#3498db';
        });

        fileLabel.addEventListener('dragleave', (e) => {
            e.preventDefault();
            fileLabel.style.background = '#f8f9fa';
            fileLabel.style.borderColor = '#bdc3c7';
        });

        fileLabel.addEventListener('drop', (e) => {
            e.preventDefault();
            fileLabel.style.background = '#f8f9fa';
            fileLabel.style.borderColor = '#bdc3c7';
            this.handleFileSelect({ target: { files: e.dataTransfer.files } });
        });
    }

    handleFileSelect(event) {
        const selectedFiles = Array.from(event.target.files);
        this.files = selectedFiles.filter(file => 
            file.type === 'text/plain' || file.name.endsWith('.srt') || file.name.endsWith('.txt') || file.name.endsWith('.html')
        );

        document.getElementById('loadBtn').disabled = this.files.length === 0;
        
        if (this.files.length > 0) {
            this.showStatus(`${this.files.length} file(s) selected`, 'info');
        } else {
            this.showStatus('No valid SRT files selected', 'error');
        }
    }

    async loadSubtitles() {
        if (this.files.length === 0) return;

        this.showStatus('Loading subtitles...', 'info');

        try {
            for (const file of this.files) {
                const content = await this.readFile(file);
                await this.sendToContentScript(content);
            }
            this.showStatus('Subtitles loaded successfully! Check the video page.', 'success');
            window.close(); // Close popup after loading
        } catch (error) {
            this.showStatus(`Error: ${error.message}`, 'error');
        }
    }

    async sendToContentScript(content) {
        try {
            // Get the current active tab
            const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
            
            if (!tab || !tab.id) {
                throw new Error('Không tìm thấy tab hiện tại');
            }
            
            console.log('Sending message to tab:', tab.id);
            
            // Test connection first
            try {
                await chrome.tabs.sendMessage(tab.id, { action: 'ping' });
                console.log('Connection test successful');
            } catch (pingError) {
                console.error('Connection test failed:', pingError);
                throw new Error('Không thể kết nối với trang web. Hãy thử reload trang và mở lại extension.');
            }
            
            // Send message to content script
            const response = await chrome.tabs.sendMessage(tab.id, {
                action: 'loadSubtitles',
                content: content
            });
            
            console.log('Response from content script:', response);
            return response;
        } catch (error) {
            console.error('Error in sendToContentScript:', error);
            if (error.message.includes('Could not establish connection') || 
                error.message.includes('Receiving end does not exist')) {
                throw new Error('Không thể kết nối với trang web. Hãy thử:\n1. Reload trang web\n2. Mở lại extension\n3. Đảm bảo đang ở trang có video');
            }
            throw error;
        }
    }

    readFile(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.onerror = (e) => reject(new Error('Failed to read file'));
            reader.readAsText(file);
        });
    }

    showStatus(message, type) {
        const statusDiv = document.getElementById('status');
        statusDiv.textContent = message;
        statusDiv.className = `status ${type}`;
        statusDiv.style.display = 'block';
        
        if (type === 'success') {
            setTimeout(() => {
                statusDiv.style.display = 'none';
            }, 3000);
        }
    }

    clearAll() {
        this.files = [];
        document.getElementById('srtFile').value = '';
        document.getElementById('loadBtn').disabled = true;
        document.getElementById('status').style.display = 'none';
    }
}

// Initialize the player when the popup loads
document.addEventListener('DOMContentLoaded', () => {
    new SRTPlayer();
});
