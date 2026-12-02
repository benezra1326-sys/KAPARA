import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { APP } from '@kapara/config';
import { AppModule } from './app.module';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { env, productionProblems } from './common/env';
import { corsOrigins, IpRateLimit, securityHeaders } from './common/security';
import { PrismaService } from './prisma/prisma.service';

async function bootstrap() {
  const e = env(); // fail fast on bad configuration
  const problems = productionProblems(e);
  if (problems.length) {
    console.error(`Refusing to start in production:\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true, bodyParser: false });
  // Real members never share a production database with fictional ones.
  if (e.NODE_ENV === 'production') {
    const demo = await app.get(PrismaService).user.count({ where: { isDemo: true } });
    if (demo > 0) {
      console.error(`Refusing to start in production: ${demo} demo accounts are in this database. Remove them with "npm run db:purge-demo -w @kapara/api".`);
      process.exit(1);
    }
  }
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix('v1', { exclude: ['health'] });
  // Sécurité HTTP : pas de signature du framework, en-têtes de sécurité, HTTPS imposé en production,
  // limite de requêtes par IP, corps JSON limités, sites web autorisés listés.
  app.disable('x-powered-by');
  app.set('trust proxy', e.TRUST_PROXY_HOPS);
  app.use(securityHeaders(e));
  app.use(new IpRateLimit(e.RATE_LIMIT_PER_MINUTE, 60_000).middleware());
  app.useBodyParser('json', { limit: '100kb' });
  app.useBodyParser('urlencoded', { limit: '20kb', extended: false });
  app.enableCors({ origin: corsOrigins(e), credentials: false, maxAge: 600 });
  app.enableShutdownHooks();
  await app.listen(e.PORT);
  app.get(Logger).log(`${APP.name} API listening on :${e.PORT}`);
}
void bootstrap();
