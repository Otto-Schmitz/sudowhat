# Sudowhat

Sudoku no navegador, sem framework e sem backend. O mesmo núcleo resolve o clássico e as variantes: cada modo é só uma lista de grupos (casas que não podem repetir 1–9), exclusões opcionais e as regiões usadas para desenhar a grade.

## Como rodar

```bash
npm install
npm run dev
```

Abre o endereço que o Vite mostrar (em geral `http://localhost:5173`).

```bash
npm test
npm run build
npm run preview
```

`npm test` roda o Vitest. `npm run build` checa o TypeScript e gera `dist/`. O app funciona offline depois da primeira visita: o service worker só é registrado no build de produção.

## Jogar

- Escolha o modo e a dificuldade no menu. **Novo mapa** troca a semente e mantém os dois.
- **Desafio diário** usa a data local. O mesmo dia gera o mesmo puzzle.
- A URL guarda `mode`, `diff` e `seed`. **Compartilhar** copia esse link. A mesma combinação reproduz o mesmo puzzle.
- **Surpresa** sorteia modo e dificuldade a partir da semente (`?mode=surprise&seed=...`). O parâmetro `diff` é ignorado nesse modo.
- Notas (lápis), apagar, desfazer e refazer. Atalhos: setas, `1`–`9`, `N`, `Backspace`, `Ctrl+Z`, `Ctrl+Shift+Z`, `Ctrl+Y`, `H`.
- A dica tem três passos: destaca a casa, explica a técnica e preenche.
- A partida, as estatísticas e as preferências ficam no `localStorage`.

## Como adicionar um modo

O solver não sabe o nome do modo. Ele só enxerga a variante compilada em `src/core/variants.ts`.

1. Inclua o identificador em `PlayMode` e em `PLAY_MODES` (`src/core/types.ts`).
2. Em `compile()`, acrescente os grupos extras (diagonal, janela, região) ou os pares de exclusão (anti-cavalo). Cada grupo tem exatamente 9 casas.
3. Se o mapa for aleatório, gere `regionIds` (81 números de 0 a 8) como o jigsaw faz, e valide tamanho e conectividade. As bordas grossas saem daí, não da lista de grupos.
4. Ajuste o alvo de pistas `TARGET_CLUES` e o limite `EXPERT_CLUES` em `src/core/generator.ts`. Escolha uma `RESERVE_SEED` que gere os quatro níveis na primeira tentativa e valide com os testes do gerador.
5. Adicione a chave `mode.seuModo` nos sete idiomas em `src/i18n/index.ts`. O TypeScript exige a chave em todos.

O gerador, o classificador e a grade passam a usar o modo sem mais nenhum `if`.

## Decisões

- **Dificuldade.** Fácil só com singles (nu ou oculto). Médio acrescenta pares e interseção entre grupos. Difícil acrescenta trios e X-Wing. Expert é o que essas técnicas não fecham, ou um puzzle com poucas pistas. O gerador só aceita o nível escolhido. Se esgotar as tentativas, usa uma grade de reserva do mesmo modo e nível e tenta permutar os dígitos com a semente da partida. O relógio não entra na escolha.
- **Jigsaw.** Nove sementes crescem sempre pela região menor. Se uma região fecha cedo, uma célula da borda passa para uma região menor e a órfã entra no lugar, desde que os dois lados continuem conexos. Se 40 tentativas falharem, o mapa é cortado de uma árvore geradora aleatória da grade. Se isso também falhar, as regiões saem de um caminho hamiltoniano aleatório na grade. O mapa aleatório nunca fica igual ao clássico. Se o preenchimento não achar solução naquele mapa, ele é descartado.
- **Anti-cavalo** não é um grupo de 9 casas. São pares de casas que não podem ter o mesmo número.
- **Windoku.** As quatro janelas são os blocos 3×3 com canto em (2,2), (2,6), (6,2) e (6,6), em coordenadas de 1 a 9. As bordas grossas continuam sendo as regiões clássicas; a janela ganha um traço na cor de destaque.
- **Erros.** O contador e o vermelho comparam com a solução e só aparecem com o limite de 3 erros ligado. Conflitos (repetição no grupo ou no salto do cavalo) são independentes e podem ser desligados.
- **Dica.** O passo 3 preenche só se o dígito bater com a solução. Se a grade já está inconsistente, a dica pede para desfazer.
- **Estatísticas.** A partida conta no primeiro lance, no modo e na dificuldade que o classificador atribuiu. Abandonar uma partida em andamento zera a sequência daquele par.

## Limitações

- Killer (gaiolas de soma) ficou para uma fase seguinte. O lugar natural é um campo opcional na variante, ao lado de `groups` e `exclusions`.
- Não há swordfish, XY-wing, chains nem forcing chains. Puzzle que precise disso sai como expert.
- A solução fica no `localStorage` para retomada, erros e dicas. Quem abrir o armazenamento vê a resposta.
- No celular a partida inteira cabe na altura da tela. As ferramentas ficam com ícone e nome, e os números em uma linha. Em um aparelho muito baixo as casas ficam menores que 44 px. No computador o teclado fica à direita do mapa, com números grandes, ferramentas circulares e o botão de novo jogo. O mapa e o painel crescem com a altura da janela.
- Não há assets nem fontes baixadas. O texto usa a fonte do sistema, inclusive para japonês, russo e chinês.
