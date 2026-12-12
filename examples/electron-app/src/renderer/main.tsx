import {render} from 'solid-js/web';
import {App} from './App';

const rootEl = document.getElementById('root');
if (rootEl) {
    render(() => <App />, rootEl);
}
