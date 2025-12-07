export class GUI {
    constructor(game) {
        this.game = game;
        this.components = [];

        this.container = document.createElement('div');
        this.container.id = 'gui-layer';
        this.container.style.position = 'absolute';
        this.container.style.top = '0';
        this.container.style.left = '0';
        this.container.style.width = '100%';
        this.container.style.height = '100%';
        this.container.style.pointerEvents = 'none'; // Let clicks pass through to canvas
        document.body.appendChild(this.container);
    }

    addComponent(component) {
        this.components.push(component);
        this.container.appendChild(component.element);
    }

    update() {
        for (const component of this.components) {
            if (component.update) component.update();
        }
    }
}
