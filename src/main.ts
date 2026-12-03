import 'dotenv/config'; // ต้องอยู่บรรทัดแรกสุด
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  const origins = (process.env.FRONTEND ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.enableCors({
    origin: origins,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  const port = Number(process.env.PORT ?? 5000);
  await app.listen(port, '0.0.0.0'); // ให้เครื่องอื่นในแลนเรียกได้

  console.log(`🚀 Server: http://localhost:${port}/api/v1`);
  console.log('CORS origins:', origins);
}
void bootstrap();