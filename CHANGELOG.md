# Changelog

## 1.1.0

- Animação de tinta quando a afinidade sobe: pincelada e respingos, a carta com o retrato e o local do
  morador, o nome, o personagem, o nível, os PA carimbados (o número antigo é derrubado), a fileira de 7
  pontos e, quando o nível sobe, "Novo benefício!" com o texto (para os jogadores, só se já foi revelado).
- Marcar a Última Demanda com 7 PA mostra a animação do Íntimo ("Última Demanda cumprida!").
- Cliques seguidos viram uma animação só (de 2 para 5, não três). Shift + clique muda sem animação.
- Botão para repetir a animação na coluna Nível (Shift: só para o mestre).
- Configurações novas: quem vê a animação (todos, só o dono do personagem ou ninguém) e, por navegador,
  com som, sem som ou desligada. Moradores ocultos nunca aparecem para os jogadores.
- Som curto sintetizado (sem arquivos), no volume de interface do Foundry.
- API: `rankUp(idDoMorador, idDoPersonagem, { local })` e `closeRankUp()`.
- Fonte Bangers (SIL OFL 1.1) incluída em `fonts/`.

## 1.0.0

- Primeira versão.
- 31 moradores de Candeh’ssa (pp. 22-23, 35-45 e 126) com local, descrição, gostos, desgostos, Última Demanda e benefícios Cordial, Leal e Íntimo; Eh’mmed e os Katharmeks começam ocultos.
- Revelação item por item (gostos, desgostos, Última Demanda, cada benefício), "Revelar tudo" e "Esconder tudo"; os jogadores veem quantos gostos e desgostos ainda faltam.
- Ocultar e mostrar um morador inteiro.
- Pontos de Afinidade por personagem (0 a 7), Última Demanda cumprida, nível de amizade e o morador com benefícios ativos (um por vez).
- Cadastro de personagens ligado aos usuários, com importação dos personagens atribuídos.
- Editor de moradores, novo morador, excluir, voltar ao texto do livro; imagem pelo seletor de arquivos ou soltando um ator.
- Notas do mestre, prévia "ver como jogador", "Mostrar a todos" e anúncios no chat.
