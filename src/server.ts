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

const app = express();
const commonEngine = new CommonEngine();

// Cache for the pre-rendered fragment
let fragmentCache: string | null = null;

// Optional: Cache invalidation endpoint
app.post('/api/clear-cache', (req, res) => {
  fragmentCache = null;
  res.json({ message: 'Cache cleared successfully' });
});

app.get(
  '**',
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: 'index.html'
  }),
);

app.get('**', async (req, res, next) => {
  const { protocol, originalUrl, baseUrl, headers } = req;

  try {
    let composedHtml: string;
    
    // Check if fragment is cached
    if (fragmentCache) {
      console.log('Using cached fragment');
      composedHtml = fragmentCache;
    } else {
      console.log('Rendering and caching fragment');
      const htmlContent = await readFile(indexHtml, 'utf-8');
      
      composedHtml = await renderApplication((context) => bootstrapApplication(FragmentComponent, {
        providers: [provideHttpClient(withFetch())]
      }, context), {
        document: htmlContent,
      });
      
      // Cache the rendered fragment
      fragmentCache = composedHtml;
    }

    const html = await commonEngine.render({
      bootstrap,
      document: composedHtml,
      url: `${protocol}://${headers.host}${originalUrl}`,
      publicPath: browserDistFolder,
      providers: [{ provide: APP_BASE_HREF, useValue: baseUrl }],
    });
    res.send(html);
  } catch (err) {
    next(err);
  }
});


if (isMainModule(import.meta.url)) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, () => {
    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

export default app;
