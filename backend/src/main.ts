import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

async function bootstrap() {
    const app = await NestFactory.create(AppModule);
    const config = app.get(ConfigService);

    app.enableCors({
        origin: config.get('CORS_ORIGIN', 'http://localhost:5173'),
        credentials: true,
    });

    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

    const swaggerConfig = new DocumentBuilder()
        .setTitle('Plataforma Apostas API')
        .setDescription('API de resultados, padrões e alertas')
        .setVersion('1.0')
        .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);

    const port = config.get('PORT', 3000);
    await app.listen(port);
    console.log(`🚀 Backend rodando em http://localhost:${port}`);
    console.log(`📄 Swagger em http://localhost:${port}/api/docs`);
}
bootstrap();
