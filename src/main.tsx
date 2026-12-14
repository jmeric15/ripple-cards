import { render } from 'preact';
import { App } from './App';
import { enablePressStates } from './design/pressable';
import './design/base.css';
import './app.css';

enablePressStates(document);
render(<App />, document.getElementById('app')!);
