# Configuração segura da Vercel

Esta aplicação usa o Supabase apenas no servidor. Nunca coloque chaves secretas em variáveis `VITE_*`, no código do navegador ou em ficheiros versionados.

## Variáveis necessárias

| Variável | Estado | Destino |
|---|---|---|
| `SUPABASE_URL` | Já configurada | Preview e Production |
| `SESSION_SECRET` | Já configurada como variável sensível | Preview e Production |
| `SUPABASE_SECRET_KEY` | Pendente | Preview e Production |
| `RESEND_API_KEY` | Pendente | Preview e Production |
| `SMTP_FROM` | Opcional; necessário quando se pretende definir explicitamente o remetente | Preview e Production |

### 1. Chave do Supabase

No painel do projeto Supabase, abra as definições de API/Keys e copie a **secret key** do projeto (prefixo `sb_secret_`). Se o projeto ainda disponibilizar apenas a chave antiga, use a `service_role` legacy.

Na Vercel, em **Project → Settings → Environment Variables**, crie:

- Name: `SUPABASE_SECRET_KEY`
- Value: a chave secreta do projeto
- Environments: Preview e Production
- Type: Sensitive

Não use a chave `anon` ou `publishable`. Não partilhe esta chave em mensagens, screenshots ou no GitHub.

### 2. Resend

Na mesma página, crie:

- Name: `RESEND_API_KEY`
- Value: a chave API criada no Resend
- Environments: Preview e Production
- Type: Sensitive

Para envio a clientes, configure no Resend um domínio de envio verificado e defina `SMTP_FROM` com um remetente desse domínio, por exemplo `Gestão de Estoque Pro <noreply@seudominio.ao>`. Não use esse exemplo literalmente sem verificar o domínio e o endereço.

### 3. Aplicar as variáveis

Depois de guardar as variáveis, faça um novo deployment Preview da branch `integration/supabase-resend-multistore`. O endpoint `/api/health/storage` deve responder com:

```json
{ "configured": true, "connected": true, "provider": "supabase" }
```

Só depois de confirmar a ligação e testar o registo de duas lojas, login, recuperação, produtos e movimentos deverá ser feito o deploy Production.

## Regras de segurança

- `SUPABASE_SECRET_KEY` e `RESEND_API_KEY` ficam exclusivamente no servidor.
- Nunca crie variáveis `VITE_SUPABASE_SECRET_KEY` ou `VITE_RESEND_API_KEY`.
- Não copie segredos para o repositório ou para esta documentação.
- A `main` deve permanecer intacta até os testes multi-loja serem aprovados.
