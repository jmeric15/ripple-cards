import { render } from 'preact';
import { App } from './App';
import './design/base.css';
import './app.css';

render(<App />, document.getElementById('app')!);
