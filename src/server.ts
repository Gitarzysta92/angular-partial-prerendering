import { APP_BASE_HREF } from '@angular/common';
import { CommonEngine, isMainModule } from '@angular/ssr/node';
import { renderApplication } from '@angular/platform-server';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient, withFetch } from '@angular/common/http';
import express from 'express';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import bootstrap from './main.server';
import { FragmentComponent } from './app/fragment.component';

const serverDistFolder = dirname(fileURLToPath(import.meta.url));
const browserDistFolder = resolve(serverDistFolder, '../browser');
const indexHtml = join(serverDistFolder, 'index.server.html');
const index2Html = join(process.cwd(), 'src/index2.html');

const app = express();
const commonEngine = new CommonEngine();

// Serve static files FIRST (before any other routes)
app.use('/polyfills.js', express.static(join(browserDistFolder, 'polyfills.js')));
app.use('/main.js', express.static(join(browserDistFolder, 'main.js')));
app.use('/styles.css', express.static(join(browserDistFolder, 'styles.css')));
app.use('/favicon.ico', express.static(join(browserDistFolder, 'favicon.ico')));
app.use('/manifest.webmanifest', express.static(join(browserDistFolder, 'manifest.webmanifest')));
app.use('/static-assets', express.static(join(browserDistFolder, 'static-assets')));
app.use('/assets', express.static(join(browserDistFolder, 'assets')));
app.use(express.static(browserDistFolder, {
  maxAge: '1y',
  index: false
}));

// Cache for the pre-rendered fragments
let indexFragmentCache: string | null = null;
let index2FragmentCache: string | null = null;

// Performance tracking
let performanceStats = {
  index: { count: 0, totalTime: 0, minTime: Infinity, maxTime: 0 },
  index2: { count: 0, totalTime: 0, minTime: Infinity, maxTime: 0 }
};

// Performance stats endpoint
app.get('/api/stats', (req, res) => {
  res.json({
    index: {
      ...performanceStats.index,
      averageTime: performanceStats.index.count > 0 ? performanceStats.index.totalTime / performanceStats.index.count : 0
    },
    index2: {
      ...performanceStats.index2,
      averageTime: performanceStats.index2.count > 0 ? performanceStats.index2.totalTime / performanceStats.index2.count : 0
    }
  });
});

// Optional: Cache invalidation endpoint
app.post('/api/clear-cache', (req, res) => {
  indexFragmentCache = null;
  index2FragmentCache = null;
  performanceStats = {
    index: { count: 0, totalTime: 0, minTime: Infinity, maxTime: 0 },
    index2: { count: 0, totalTime: 0, minTime: Infinity, maxTime: 0 }
  };
  res.json({ message: 'Cache cleared and stats reset successfully' });
});

// Static files will be served at the end

// Test route
app.get('/test', (req, res) => {
  res.json({ message: 'Test route working!' });
});

// Route for index2.html - moved before default route
app.get('/index2', async (req, res, next) => {
  console.log('🎯 Index2 route hit!');
  console.log('Index2 file path:', index2Html);
  console.log('Request URL:', req.url);
  console.log('Request path:', req.path);
  const { protocol, originalUrl, baseUrl, headers } = req;
  const startTime = process.hrtime.bigint();

  try {
    let composedHtml: string;
    
    // Check if fragment is cached
    if (index2FragmentCache) {
      console.log('Using cached index2 fragment');
      composedHtml = index2FragmentCache;
    } else {
      console.log('Rendering and caching index2 fragment');
      console.log('Reading file from:', index2Html);
      const htmlContent = await readFile(index2Html, 'utf-8');
      console.log('File read successfully, length:', htmlContent.length);
      
      composedHtml = await renderApplication((context) => bootstrapApplication(FragmentComponent, {
        providers: [provideHttpClient(withFetch())]
      }, context), {
        document: htmlContent,
      });
      
      // Cache the rendered fragment
      index2FragmentCache = composedHtml;
    }

    const html = await commonEngine.render({
      bootstrap,
      document: composedHtml,
      url: `${protocol}://${headers.host}${originalUrl}`,
      publicPath: browserDistFolder,
      providers: [{ provide: APP_BASE_HREF, useValue: baseUrl }],
    });
    
    // Log performance
    const endTime = process.hrtime.bigint();
    const renderTime = Number(endTime - startTime) / 1000000; // Convert to milliseconds
    
    performanceStats.index2.count++;
    performanceStats.index2.totalTime += renderTime;
    performanceStats.index2.minTime = Math.min(performanceStats.index2.minTime, renderTime);
    performanceStats.index2.maxTime = Math.max(performanceStats.index2.maxTime, renderTime);
    
    console.log(`🚀 Index2 render time: ${renderTime.toFixed(2)}ms (avg: ${(performanceStats.index2.totalTime / performanceStats.index2.count).toFixed(2)}ms)`);
    
    res.json({ 
      renderTime: renderTime,
      averageTime: performanceStats.index2.totalTime / performanceStats.index2.count,
      count: performanceStats.index2.count
    });
  } catch (err) {
    console.error('Error in index2 route:', err);
    next(err);
  }
});

// Default route for index.html
app.get('/index1231', async (req, res, next) => {
  console.log(`🎯 Default route hit for: ${req.path}`);
  const { protocol, originalUrl, baseUrl, headers } = req;
  const startTime = process.hrtime.bigint();

  try {
    let composedHtml: string;
    
    // Check if fragment is cached
    if (indexFragmentCache) {
      console.log('Using cached index fragment');
      composedHtml = indexFragmentCache;
    } else {
      console.log('Rendering and caching index fragment');
      const htmlContent = await readFile(indexHtml, 'utf-8');
      
      composedHtml = await renderApplication((context) => bootstrapApplication(FragmentComponent, {
        providers: [provideHttpClient(withFetch())]
      }, context), {
        document: htmlContent,
      });
      
      // Cache the rendered fragment
      indexFragmentCache = composedHtml;
    }

    const html = await commonEngine.render({
      bootstrap,
      document: composedHtml,
      url: `${protocol}://${headers.host}${originalUrl}`,
      publicPath: browserDistFolder,
      providers: [{ provide: APP_BASE_HREF, useValue: baseUrl }],
    });
    
    // Log performance
    const endTime = process.hrtime.bigint();
    const renderTime = Number(endTime - startTime) / 1000000; // Convert to milliseconds
    
    performanceStats.index.count++;
    performanceStats.index.totalTime += renderTime;
    performanceStats.index.minTime = Math.min(performanceStats.index.minTime, renderTime);
    performanceStats.index.maxTime = Math.max(performanceStats.index.maxTime, renderTime);
    
    console.log(`🚀 Index render time: ${renderTime.toFixed(2)}ms (avg: ${(performanceStats.index.totalTime / performanceStats.index.count).toFixed(2)}ms)`);
    
    res.json({ 
      renderTime: renderTime,
      averageTime: performanceStats.index.totalTime / performanceStats.index.count,
      count: performanceStats.index.count
    });
  } catch (err) {
    next(err);
  }
});


if (isMainModule(import.meta.url)) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, () => {
    console.log(`Node Express server listening on http://localhost:${port}`);
    console.log(`📊 Performance measurement enabled:`);
    console.log(`  GET / - index.html (with performance logging)`);
    console.log(`  GET /index2 - index2.html (with performance logging)`);
    console.log(`  GET /api/stats - View performance statistics`);
    console.log(`  POST /api/clear-cache - Clear cache and reset stats`);
  });
}

export default app;
