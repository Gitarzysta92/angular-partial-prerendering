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
const baseIndexHtml = join(process.cwd(), 'src/index.html');
const baseIndex2Html = join(process.cwd(), 'src/index3.html');
const baseIndex3Html = join(process.cwd(), 'src/index4.html');
const headTemplate = join(process.cwd(), 'src/head.tmp');
const contentTemplate = join(process.cwd(), 'src/content.tmp');

const app = express();
const commonEngine = new CommonEngine();

// Serve static files FIRST (before any other routes) - Angular build artifacts and assets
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

// Cache for the pre-rendered Angular fragments (one per route)
let indexFragmentCache: string | null = null;
let index2FragmentCache: string | null = null;
let templateFragmentCache: string | null = null;
let template2FragmentCache: string | null = null;
let template3FragmentCache: string | null = null;

// Cache for template files read at startup
let headContentCache: string | null = null;
let contentDataCache: string | null = null;

// Performance tracking for all routes (index, index2, template)
let performanceStats = {
  index: { count: 0, totalTime: 0, minTime: Infinity, maxTime: 0 },
  index2: { count: 0, totalTime: 0, minTime: Infinity, maxTime: 0 },
  template: { count: 0, totalTime: 0, minTime: Infinity, maxTime: 0 }
};

// Performance measurement utilities
interface PerformanceResult {
  renderTime: number;
  averageTime: number;
  count: number;
}

function startPerformanceMeasurement(): bigint {
  return process.hrtime.bigint();
}

function endPerformanceMeasurement(startTime: bigint): number {
  const endTime = process.hrtime.bigint();
  return Number(endTime - startTime) / 1000000; // Convert to milliseconds
}

function updatePerformanceStats(endpoint: 'index' | 'index2' | 'template', renderTime: number): void {
  const stats = performanceStats[endpoint];
  stats.count++;
  stats.totalTime += renderTime;
  stats.minTime = Math.min(stats.minTime, renderTime);
  stats.maxTime = Math.max(stats.maxTime, renderTime);
}

function getPerformanceResult(endpoint: 'index' | 'index2' | 'template', renderTime: number): PerformanceResult {
  const stats = performanceStats[endpoint];
  return {
    renderTime,
    averageTime: stats.totalTime / stats.count,
    count: stats.count
  };
}

function logPerformance(endpoint: string, renderTime: number, averageTime: number): void {
  console.log(`🚀 ${endpoint} render time: ${renderTime.toFixed(2)}ms (avg: ${averageTime.toFixed(2)}ms)`);
}

// Initialize template files at startup
async function initializeTemplateFiles(): Promise<void> {
  try {
    console.log('📁 Reading template files at startup...');
    const [headContent, contentData] = await Promise.all([
      readFile(headTemplate, 'utf-8'),
      readFile(contentTemplate, 'utf-8')
    ]);
    
    headContentCache = headContent;
    contentDataCache = contentData;
    
    console.log(`✅ Template files loaded successfully:`);
    console.log(`   - head.tmp: ${headContent.length} characters`);
    console.log(`   - content.tmp: ${contentData.length} characters`);
  } catch (err) {
    console.error('❌ Error loading template files:', err);
    throw err;
  }
}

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
    },
    template: {
      ...performanceStats.template,
      averageTime: performanceStats.template.count > 0 ? performanceStats.template.totalTime / performanceStats.template.count : 0
    }
  });
});

// Cache invalidation endpoint - clears fragment caches and resets performance stats
app.post('/api/clear-cache', (req, res) => {
  indexFragmentCache = null;
  index2FragmentCache = null;
  templateFragmentCache = null;
  template2FragmentCache = null;
  template3FragmentCache = null;
  // Note: Template file caches (headContentCache, contentDataCache) are not cleared
  // as they are read at startup and should remain constant
  performanceStats = {
    index: { count: 0, totalTime: 0, minTime: Infinity, maxTime: 0 },
    index2: { count: 0, totalTime: 0, minTime: Infinity, maxTime: 0 },
    template: { count: 0, totalTime: 0, minTime: Infinity, maxTime: 0 }
  };
  res.json({ message: 'Cache cleared and stats reset successfully' });
});

// Static files will be served at the end

// Test route
app.get('/test', (req, res) => {
  res.json({ message: 'Test route working!' });
});

// Route for /index2 - renders index2.html with Angular SSR
app.get('/index2', async (req, res, next) => {
  console.log('🎯 Index2 route hit!');
  const { protocol, originalUrl, baseUrl, headers } = req;
  const startTime = startPerformanceMeasurement();

  try {
    let composedHtml: string;
    
    // Check if fragment is cached
    if (index2FragmentCache) {
      console.log('Using cached index2 fragment');
      composedHtml = index2FragmentCache;
    } else {
      console.log('Rendering and caching index2 fragment');
      const htmlContent = await readFile(index2Html, 'utf-8');
      
      composedHtml = await renderApplication((context) => bootstrapApplication(FragmentComponent, {
        providers: [provideHttpClient(withFetch())]
      }, context), {
        document: htmlContent,
      });
      
      // Cache the rendered fragment
      index2FragmentCache = composedHtml;
    }

    const finalHtml = await commonEngine.render({
      bootstrap,
      document: composedHtml,
      url: `${protocol}://${headers.host}/`,
      publicPath: browserDistFolder,
      providers: [{ provide: APP_BASE_HREF, useValue: baseUrl }],
    });
    
    // Calculate and update performance metrics
    const renderTime = endPerformanceMeasurement(startTime);
    updatePerformanceStats('index2', renderTime);
    const result = getPerformanceResult('index2', renderTime);
    logPerformance('Index2', renderTime, result.averageTime);
    
    res.send(finalHtml);
  } catch (err) {
    console.error('Error in index2 route:', err);
    next(err);
  }
});

// Route for /index1231 - renders index.server.html with Angular SSR
app.get('/index1231', async (req, res, next) => {
  console.log(`🎯 Default route hit for: ${req.path}`);
  const { protocol, originalUrl, baseUrl, headers } = req;
  const startTime = startPerformanceMeasurement();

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

    const finalHtml = await commonEngine.render({
      bootstrap,
      document: composedHtml,
      url: `${protocol}://${headers.host}/`,
      publicPath: browserDistFolder,
      providers: [{ provide: APP_BASE_HREF, useValue: baseUrl }],
    });
    
    // Calculate and update performance metrics
    const renderTime = endPerformanceMeasurement(startTime);
    updatePerformanceStats('index', renderTime);
    const result = getPerformanceResult('index', renderTime);
    logPerformance('Index', renderTime, result.averageTime);
    
    res.send(finalHtml);
  } catch (err) {
    next(err);
  }
});

// Route for /template - combines index.html with head.tmp and content.tmp templates
app.get('/template', async (req, res, next) => {
  console.log('🎯 Template route hit!');
  const { protocol, originalUrl, baseUrl, headers } = req;
  const startTime = startPerformanceMeasurement();

  try {
    let composedHtml: string;
    
    // Check if fragment is cached
    if (templateFragmentCache) {
      console.log('Using cached template fragment');
      composedHtml = templateFragmentCache;
    } else {
      console.log('Rendering and caching template fragment');
      
      // Read base HTML template
      const baseHtml = await readFile(baseIndexHtml, 'utf-8');
      
      // Render the Angular application first
      composedHtml = await renderApplication((context) => bootstrapApplication(FragmentComponent, {
        providers: [provideHttpClient(withFetch())]
      }, context), {
        document: baseHtml,
      });
      
      // Cache the rendered fragment
      templateFragmentCache = composedHtml;
    }

    // Render with Angular SSR engine using root URL to avoid routing conflicts
    const renderedHtml = await commonEngine.render({
      bootstrap,
      document: composedHtml,
      url: `${protocol}://${headers.host}/`,
      publicPath: browserDistFolder,
      providers: [{ provide: APP_BASE_HREF, useValue: baseUrl }],
    });

    // Use cached template files (read at startup)
    if (!headContentCache || !contentDataCache) {
      throw new Error('Template files not initialized at startup');
    }
    
    // Merge templates into the final rendered HTML
    const finalHtml = renderedHtml
      .replace('<head>', `<head>\n${headContentCache}`)
      .replace(/<!--content-here-->/s, contentDataCache);
    
    // Calculate and update performance metrics
    const renderTime = endPerformanceMeasurement(startTime);
    updatePerformanceStats('template', renderTime);
    const result = getPerformanceResult('template', renderTime);
    logPerformance('Template', renderTime, result.averageTime);
    
    // Return the final merged HTML
    res.send(finalHtml);
  } catch (err) {
    console.error('Error in template route:', err);
    next(err);
  }
});




// Route for /template2 - renders FragmentComponent and combines with index3.html template and head injection
app.get('/template2', async (req, res, next) => {
  console.log('🎯 Template route hit!');
  const { protocol, originalUrl, baseUrl, headers } = req;
  const startTime = startPerformanceMeasurement();

  try {
    let composedHtml: string;
    
    // Check if fragment is cached
    if (template2FragmentCache) {
      console.log('Using cached template fragment');
      composedHtml = template2FragmentCache;
    } else {
      console.log('Rendering and caching template fragment');
      
      
      // Render the Angular application first
      composedHtml = await renderApplication((context) => bootstrapApplication(FragmentComponent, {
        providers: [provideHttpClient(withFetch())]
      }, context), {   document: '<app-fragment></app-fragment>' });
      
      // Cache the rendered fragment
      template2FragmentCache = composedHtml;
    }

    // Render with Angular SSR engine using root URL to avoid routing conflicts
    const renderedHtml = await commonEngine.render({
      bootstrap,
      document: await readFile(baseIndex2Html, 'utf-8'),
      url: `${protocol}://${headers.host}/`,
      publicPath: browserDistFolder,
      providers: [{ provide: APP_BASE_HREF, useValue: baseUrl }],
    });

    // Use cached template files (read at startup)
    if (!headContentCache || !contentDataCache) {
      throw new Error('Template files not initialized at startup');
    }
    
    // Merge templates into the final rendered HTML
    const finalHtml = renderedHtml
      .replace('<head>', `<head>\n${headContentCache}`)
      .replace(/<!--content-here-->/s, composedHtml);
    
    // Calculate and update performance metrics
    const renderTime = endPerformanceMeasurement(startTime);
    updatePerformanceStats('template', renderTime);
    const result = getPerformanceResult('template', renderTime);
    logPerformance('Template', renderTime, result.averageTime);
    
    // Return the final merged HTML
    res.send(finalHtml);
  } catch (err) {
    console.error('Error in template route:', err);
    next(err);
  }
});





// Route for /template3 - renders FragmentComponent and combines with index4.html template (no head injection)
app.get('/template3', async (req, res, next) => {
  console.log('🎯 Template route hit!');
  const { protocol, originalUrl, baseUrl, headers } = req;
  const startTime = startPerformanceMeasurement();

  try {
    let composedHtml: string;
    
    // Check if fragment is cached
    if (template3FragmentCache) {
      console.log('Using cached template fragment');
      composedHtml = template3FragmentCache;
    } else {
      console.log('Rendering and caching template fragment');
      
      
      // Render the Angular application first
      composedHtml = await renderApplication((context) => bootstrapApplication(FragmentComponent, {
        providers: [provideHttpClient(withFetch())]
      }, context), {   document: '<app-fragment></app-fragment>' });
      
      // Cache the rendered fragment
      template3FragmentCache = composedHtml;
    }

    // Render with Angular SSR engine using root URL to avoid routing conflicts
    const renderedHtml = await commonEngine.render({
      bootstrap,
      document: await readFile(baseIndex3Html, 'utf-8'),
      url: `${protocol}://${headers.host}/`,
      publicPath: browserDistFolder,
      providers: [{ provide: APP_BASE_HREF, useValue: baseUrl }],
    });

    // Use cached template files (read at startup)
    if (!headContentCache || !contentDataCache) {
      throw new Error('Template files not initialized at startup');
    }
    
    // Merge templates into the final rendered HTML
    const finalHtml = renderedHtml
      .replace(/<!--content-here-->/s, composedHtml);
    
    // Calculate and update performance metrics
    const renderTime = endPerformanceMeasurement(startTime);
    updatePerformanceStats('template', renderTime);
    const result = getPerformanceResult('template', renderTime);
    logPerformance('Template', renderTime, result.averageTime);
    
    // Return the final merged HTML
    res.send(finalHtml);
  } catch (err) {
    console.error('Error in template route:', err);
    next(err);
  }
});






if (isMainModule(import.meta.url)) {
  const port = process.env['PORT'] || 4000;
  
  // Initialize template files at startup
  initializeTemplateFiles().then(() => {
    app.listen(port, () => {
      console.log(`Node Express server listening on http://localhost:${port}`);
      console.log(`📊 Available routes with performance measurement:`);
      console.log(`  GET /index1231 - index.server.html with Angular SSR`);
      console.log(`  GET /index2 - index2.html with Angular SSR`);
      console.log(`  GET /template - index.html + head.tmp + content.tmp templates`);
      console.log(`  GET /template2 - FragmentComponent + index3.html template`);
      console.log(`  GET /template3 - FragmentComponent + index4.html template (no head injection)`);
      console.log(`  GET /test - Test route`);
      console.log(`  GET /api/stats - View performance statistics`);
      console.log(`  POST /api/clear-cache - Clear cache and reset stats`);
    });
  }).catch((err) => {
    console.error('❌ Failed to initialize server:', err);
    process.exit(1);
  });
}

export default app;