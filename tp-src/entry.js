// One file, two modes: the teleprompter app, or (#screen) the text window it opens on the second monitor.
if (location.hash === '#screen') import('./screen.js').then(m => m.startScreen());
else import('./app.js').then(m => m.startApp());
