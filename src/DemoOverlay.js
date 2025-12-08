export class DemoOverlay {
    constructor(durationSeconds = 2 * 60 * 60) {
        this.durationSeconds = durationSeconds;
        this.startTimestamp = performance.now() / 1000; // seconds
        this.visible = false;
        this.container = this.createOverlayElement();
    }

    createOverlayElement() {
        const div = document.createElement('div');
        div.style.position = 'absolute';
        div.style.top = '40px';
        div.style.left = '50%';
        div.style.transform = 'translateX(-50%)';
        div.style.padding = '16px 32px';
        div.style.borderRadius = '12px';
        div.style.background = 'rgba(0, 0, 0, 0.7)';
        div.style.color = '#ffffff';
        div.style.fontFamily = '"Jura", sans-serif';
        div.style.fontSize = '48px';
        div.style.fontWeight = '800';
        div.style.letterSpacing = '2px';
        div.style.zIndex = '9999';
        div.style.pointerEvents = 'none'; // don't block clicks
        div.style.border = '2px solid rgba(255, 255, 255, 0.1)';
        div.style.boxShadow = '0 4px 20px rgba(0, 0, 0, 0.6)';
        div.style.textShadow = '0 2px 4px rgba(0,0,0,0.5)';
        div.style.whiteSpace = 'nowrap';
        div.style.display = 'none'; // Hidden by default

        this.textSpan = document.createElement('span');
        div.appendChild(this.textSpan);

        document.body.appendChild(div);
        return div;
    }

    formatTime(seconds) {
        const s = Math.max(0, Math.floor(seconds));
        const h = Math.floor(s / 3600);
        const m = Math.floor((s % 3600) / 60);
        const sec = s % 60;
        const pad = (n) => String(n).padStart(2, '0');
        return `${pad(h)}:${pad(m)}:${pad(sec)}`;
    }

    update() {
        if (!this.visible) {
            this.container.style.display = 'none';
            return;
        }
        this.container.style.display = 'block';

        const now = performance.now() / 1000;
        const elapsed = now - this.startTimestamp;
        const remaining = Math.max(0, this.durationSeconds - elapsed);

        const timeStr = this.formatTime(remaining);
        this.textSpan.textContent = `BACK IN ${timeStr}`;
    }

    setVisible(visible) {
        this.visible = visible;
        this.container.style.display = visible ? 'block' : 'none';
    }

    setDuration(seconds) {
        this.durationSeconds = seconds;
        // Reset start timestamp to maintain relative countdown if needed, 
        // or just update duration. 
        // If we change duration on the fly, we probably want to restart the countdown 
        // or adjust it. Let's assume we just update the target duration.
        // But if we want to set a specific time remaining, we might need to adjust startTimestamp.
        // For simplicity, let's just update durationSeconds.
    }

    dispose() {
        if (this.container && this.container.parentNode) {
            this.container.parentNode.removeChild(this.container);
        }
    }
}
