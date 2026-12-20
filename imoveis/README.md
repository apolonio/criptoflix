# Kasa 360

Código da versão 38 de 18/12/2026, preparado para distribuição pública com cadastro fictício e sem recuperação de valores pessoais. O código de origem no Sites é f9a2252035d53645aac5e63dd82b6f1eada431b3.

O painel reúne imóveis, documentos, contratos, movimentações, finanças, investimentos e criptomoedas. A área de criptomoedas exige administrador ativo e aceita apenas endereços públicos.

## Desenvolvimento

Na pasta imoveis, use Node.js 22.13 ou superior e npm.

```sh
npm ci
node --import tsx --test lib/*.test.ts
npx tsc --noEmit
npm run build
npm run dev
```

## Ambiente

Configure autenticação do ChatGPT e recursos isolados de desenvolvimento. Use o binding DB para Cloudflare D1 e BUCKET para R2. Consulte drizzle/ para o esquema inicial de um banco vazio. O identificador do projeto foi omitido de .openai/hosting.json. Configure-o no ambiente de destino antes de publicar.

Os dados reais ficam fora do Git. O histórico de investimentos, documentos e endereços não acompanha o código. O repositório e a publicação no Sites são independentes.
