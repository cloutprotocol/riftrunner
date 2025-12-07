export class DemoOverlay {
    constructor(durationSeconds = 2 * 60 * 60) {
        this.durationSeconds = durationSeconds;
        this.startTimestamp = performance.now() / 1000; // seconds
        this.container = this.createOverlayElement();
    }

    createOverlayElement() {
        const div = document.createElement('div');
        div.style.position = 'absolute';
        div.style.top = '20px';
        div.style.right = '20px';
        div.style.padding = '12px 16px';
        div.style.borderRadius = '6px';
        div.style.background = 'rgba(0, 0, 0, 0.6)';
        div.style.color = '#ffffff';
        div.style.fontFamily = 'system-ui, sans-serif';
        div.style.fontSize = '24px';
        div.style.fontWeight = 'bold';
        div.style.zIndex = '9999';
        div.style.pointerEvents = 'none'; // don't block clicks
        div.style.border = '1px solid rgba(255, 255, 255, 0.2)';
        div.style.boxShadow = '0 0 10px rgba(0, 0, 0, 0.5)';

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
        const now = performance.now() / 1000;
        const elapsed = now - this.startTimestamp;
        const remaining = Math.max(0, this.durationSeconds - elapsed);

        const timeStr = this.formatTime(remaining);
        this.textSpan.textContent = `BACK IN ${timeStr}`;
    }

    dispose() {
        if (this.container && this.container.parentNode) {
            this.container.parentNode.removeChild(this.container);
        }
    }
}
