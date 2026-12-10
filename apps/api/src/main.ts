import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp, createAdapter } from './app.setup';

// Local development: read apps/api/.env if present. Variables already set (e.g. on Render) win.
try {
  process.loadEnvFile();
} catch {
  /* no .env file — rely on the real environment */
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, createAdapter(), { bodyParser: false });
  configureApp(app);
  const port = Number(process.env.PORT || 3000);
  await app.listen(port, '0.0.0.0');
}

void bootstrap();
