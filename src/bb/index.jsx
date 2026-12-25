import React from 'react';
import { createRoot } from 'react-dom/client';
import { Page } from './page.jsx';
import { searchProvider, subscribePanel } from './bridge.mjs';

const model = JSON.parse(document.getElementById('graph-data').textContent);
const root = createRoot(document.getElementById('app'));
const searchIds = searchProvider();
// BB gives a snapshot tab the height of its map. Only the project panel and a
// page of its own have a shape that can choose the direction.
const { dataset } = document.documentElement;
const sized = !('mmBb' in dataset) || 'mmPanel' in dataset;
const render = (data) => root.render(<Page model={data} searchIds={searchIds} sized={sized} />);
render(model);
subscribePanel(model, render);
