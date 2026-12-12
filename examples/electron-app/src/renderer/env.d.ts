import type {MindBridge} from '../preload/bridge';

declare global {
    interface Window {
        mindBridge?: MindBridge;
    }
}

declare module '*.module.css' {
    const classes: {readonly [key: string]: string};
    export default classes;
}
