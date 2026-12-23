# Ranking

## Como funciona hoje

O jogo é um site estático, aberto por link a partir do app do evento. Ele **não tem login**, então não sabe quem é a pessoa
nem a equipe dela. Por isso o ranking atual fica **só no aparelho** (`localStorage`, com `try/catch` para modo privado e
armazenamento cheio). Ao fim do campeonato a pessoa digita um apelido e o resultado entra no top 10 local.

## Ponto de integração com o Supabase

Tudo já está pronto no código, desligado por padrão:

1. **Migração**: `supabase/migrations/20261210120000_corrida_atomika_results.sql` (não foi aplicada em nenhum projeto).
   - Tabela `corrida_atomika_results` (usuário, apelido, equipe opcional, personagem, pontos totais, tempo total, data).
   - RLS: cada pessoa autenticada insere só o próprio resultado (`user_id = auth.uid()`) e lê só os próprios; ninguém
     edita ou apaga pelo cliente.
   - `corrida_atomika_top10()`: função pública que devolve o top 10 (melhor resultado de cada pessoa) **sem** `user_id`.
2. **Cliente**: `src/games/corrida-atomika/ui/ranking.js` (`saveRemote`, `topRemote`). Liga quando a página define, antes
   de `main.js`:

```html
<script>
  window.CORRIDA_ATOMIKA_CONFIG = {
    supabaseUrl: 'https://SEU-PROJETO.supabase.co',
    supabaseAnonKey: 'CHAVE_PUBLICAVEL',          // anon/publishable: é pública por definição
    getAccessToken: async () => '<JWT do usuário logado>',
  };
</script>
```

Para ter o JWT é preciso um login no próprio jogo (Supabase Auth) ou o app do evento passar uma sessão para o jogo. Como o
app do evento usa Firebase e abre o jogo por link, a opção mais simples é um login por e-mail (link mágico) dentro do jogo.

**Nunca** coloque a chave de serviço (`service_role`) no front nem no repositório.
