# Sistema do Depósito de Bebidas

Sistema web para controlar vendas, estoque, fiado, caixa e relatórios de um depósito de bebidas. Funciona no navegador, no computador e no celular, sem precisar instalar nada.

**O que ele faz:** login com usuário e senha; vendas com desconto e troco; pagamento em dinheiro, Pix, cartão de débito ou crédito, ou fiado; comprovante da venda para enviar pelo WhatsApp; cancelamento de venda com devolução ao estoque; caixa do dia separado por forma de pagamento; controle de fiado com recebimento parcial, histórico e extrato para o cliente; gastos e contas a pagar com lucro líquido; produtos com categoria, custo, preço, lucro e estoque mínimo; relatórios com gráficos e exportação para Excel (CSV); backup e restauração.

---

## Estrutura das pastas

```
deposito-bebidas/
├── index.html            Página principal (estrutura das telas)
├── config.js             ← CONFIGURAÇÃO: nome da loja e onde salvar os dados
├── firestore.rules       Regras de segurança (só para o modo Firebase)
├── README.md             Este guia
├── assets/
│   ├── icon.svg          Ícone da aba do navegador
│   └── logo-md-sistemas.png  Logo da tela de entrada
├── css/
│   └── styles.css        Visual (cores, fontes, layout)
└── js/
    ├── utils.js          Formatação de dinheiro e datas, cálculos
    ├── state.js          Estado do sistema e constantes (categorias padrão etc.)
    ├── storage.js        Banco de dados: modo local (navegador) ou Firebase (nuvem)
    ├── ui.js             Avisos, janelas e confirmações
    ├── perms.js          Perfis (Balcão, Funcionário, Gerente, Dono) e permissões
    ├── auth.js           Login, senhas, usuários e código de recuperação
    ├── charts.js         Gráficos (desenhados pelo próprio sistema, em SVG)
    ├── export.js         Download de arquivos e exportação CSV
    ├── share.js          Cupom de venda (imprimir, WhatsApp, compartilhar, copiar) e extrato do cliente
    ├── app.js            Inicialização, login e navegação
    └── screens/          Um arquivo por tela
        ├── inicio.js
        ├── venda.js
        ├── vendas.js
        ├── caixa.js
        ├── fiado.js
        ├── produtos.js
        ├── clientes.js
        ├── relatorio.js
        ├── gastos.js
        └── config.js
```

O projeto não tem etapa de compilação: são arquivos HTML, CSS e JavaScript puros. Dá pra editar com qualquer editor (o VS Code é uma boa opção) e publicar do jeito que estão.

---

## Testar no seu computador

Abra o arquivo `index.html` com dois cliques. Ele abre no navegador e já funciona no modo local.

> Os dados criados nesse teste ficam guardados para esse arquivo, nesse navegador. Quando você publicar o site, o endereço muda e ele começa vazio — use **Configurações → Baixar backup** aqui e **Restaurar backup** no site para levar os dados.

---

## Login e senha

**Primeiro acesso.** A tela de entrada tem só o login. Na primeira vez que o sistema abre (quando ainda não existe nenhuma conta), ele já vem com um **acesso inicial**: usuário `admin` e senha `admin`. A própria tela mostra esse aviso enquanto o acesso não for usado. Ao entrar com ele, o sistema pede na hora o **seu nome**, o **usuário ou e-mail** que você vai usar e uma **senha nova** (diferente de `admin`). Depois disso, o acesso `admin`/`admin` deixa de funcionar e você é o administrador. Em seguida, aparece um **código de recuperação**, como `K7M2-Q9TX`. Anote esse código e guarde fora do computador: ele é o que permite criar uma nova senha se você esquecer a atual.

> Quer outro usuário ou senha para o acesso inicial? Troque em `config.js` → `acessoInicial`. Isso só vale para aparelhos que ainda não têm nenhuma conta.

**Já tem conta em outro aparelho?** No modo local, cada computador e navegador guarda os próprios dados. Num aparelho novo (ou depois de publicar o site num endereço novo), entre com `admin` / `admin` e, na tela **Crie o seu acesso**, clique em **Tenho um backup de outro aparelho**. Escolha o arquivo de backup do outro aparelho (**Configurações → Baixar backup** lá) e entre com o mesmo usuário (ou e-mail) e senha de sempre. No modo Firebase isso não é necessário: a conta e os dados ficam na nuvem.

**Usuário ou e-mail.** O login tem um campo só, **Usuário ou e-mail**: o sistema reconhece sozinho o que foi digitado (com "@" é e-mail). Ao criar o acesso, seja na tela **Crie o seu acesso** ou em **Novo usuário**, digite no mesmo campo um nome de usuário (como `ze`) ou um e-mail (como `ze@gmail.com`). Uma conta pode ter os dois: cada pessoa pode cadastrar o próprio e-mail em **Configurações → Cadastrar meu e-mail**, confirmando com a senha, e o administrador pode cadastrar o e-mail dos outros no botão **E-mail** da lista. Depois disso, ela entra com qualquer um dos dois. O e-mail aqui serve só para entrar: no modo local, o sistema não envia mensagens (a senha esquecida continua sendo recuperada pelo código de recuperação).

**Outras pessoas.** Em **Configurações → Usuários e permissões**, o dono cria um usuário para cada pessoa (por exemplo, quem fica no balcão). As vendas, os recebimentos de fiado, os gastos e as alterações de venda registram quem fez cada coisa. Veja a seção **Usuários, perfis e permissões** logo abaixo.

- **Só quem tem a permissão de usuários cadastra pessoas.** A tela de entrada não tem opção de criar conta: quem não tem acesso pede ao dono, que cria em **Novo usuário**.
- Cada pessoa pode trocar a própria senha.
- Não dá para remover a si mesmo nem a última pessoa que gerencia usuários.
- **Manter conectado neste aparelho:** o sistema não pede a senha de novo naquele computador até alguém clicar em **Sair**. Sem essa opção marcada, a sessão termina ao fechar a aba.
- **Esqueci a senha:** na tela de entrada, use o código de recuperação. Se você não tiver o código, outro administrador pode definir uma nova senha para você.
- Depois de 5 senhas erradas seguidas, o sistema espera 30 segundos antes de deixar tentar de novo.

**Sobre a segurança.** A senha nunca é guardada. O sistema guarda só um código embaralhado (hash PBKDF2), que não dá para converter de volta na senha, nem no backup. No **modo local**, o login impede que alguém use o sistema sem senha. Mas os dados ficam no navegador do computador, então quem tiver acesso técnico a ele poderia lê-los por fora do sistema. Para uma proteção de verdade, use o **modo Firebase**: nele o login é do próprio Firebase (usuários criados no console do Firebase, passo 5) e os dados ficam protegidos no servidor. No modo Firebase, as contas são criadas pelo administrador no console do Firebase.

O backup inclui os usuários, com as senhas embaralhadas. **Restaurar** um backup antigo, sem usuários, mantém os usuários atuais. **Apagar todos os dados** também mantém os usuários.

## Usuários, perfis e permissões

Cada usuário tem um **perfil**, que já vem com as permissões marcadas:

| Perfil | O que pode fazer |
|---|---|
| **Balcão** (o principal) | Fazer vendas e vender/receber fiado. É o perfil que vem marcado ao criar um usuário. |
| **Funcionário** | Tudo do Balcão, mais ver as vendas e o caixa do dia, dar desconto, cuidar dos clientes e dar entrada no estoque. |
| **Gerente** | Tudo do dia a dia, inclusive relatórios, lucros, produtos e preços, gastos, cancelar e editar vendas. Não mexe em usuários nem nas configurações. |
| **Dono** | Pode tudo, inclusive criar usuários, dar permissões e mexer nas configurações. |

Em **Novo usuário** ou no botão **Permissões** de cada pessoa, escolha o perfil e, se quiser, marque ou desmarque permissões uma por uma. Aí o perfil aparece como **personalizado** (ex.: "Balcão (personalizado)"), e **Voltar ao padrão do perfil** desfaz. As permissões são:

- Ver relatórios e faturamento (tela Relatório, baixar relatórios e os valores do Início)
- Ver lucros e custos (lucro, margem e valor de custo, em qualquer tela e nos relatórios baixados)
- Ver o histórico de vendas · Cancelar e editar vendas · Ver o caixa do dia
- Dar desconto e mudar o valor no carrinho · Vender fiado e receber do fiado
- Cadastrar e editar clientes · Cadastrar e editar produtos e preços · Dar entrada no estoque
- Ver e lançar gastos · Criar usuários e dar permissões · Mexer nas configurações (nome e logo, backup, apagar dados)

Todos podem fazer vendas à vista e ver o Início. O que a pessoa não pode usar some do menu e das telas. Quem não vê o faturamento tem no Início um painel com atalhos (Nova venda, Fiado...). As mudanças valem na hora, até para quem já está com o sistema aberto.

Contas criadas antes desta versão: quem era administrador vira **Dono**; as outras viram **Gerente** (o mesmo acesso de antes, menos usuários e configurações).

**No modo Firebase:**

- O dono cria o usuário em **Novo usuário** (nome, e-mail, senha de pelo menos 6 caracteres e perfil): a conta de login é criada no Firebase na hora, sem precisar abrir o console. Também dá para criar a conta no console do Firebase: quando a pessoa entrar pela primeira vez, ela aparece na lista como **Balcão** e o dono ajusta.
- **Primeiro acesso depois desta versão:** quem entrar primeiro vira **Dono**. Para garantir que seja você, coloque o seu e-mail em `config.js` → `emailDoDono` antes de publicar (ou entre primeiro). Os outros entram como Balcão.
- **Redefinir senha** manda um e-mail do Firebase com o link para criar uma senha nova. **Trocar minha senha** faz o mesmo para você.
- O ✕ **desativa** a pessoa (o Firebase não deixa o sistema apagar a conta de login). Ela não entra mais e dá para **Reativar** depois.
- Publique de novo as regras do arquivo `firestore.rules` (passo 3 do Firebase): elas impedem que alguém aumente as próprias permissões ou mude as dos outros sem ter a permissão de usuários, e bloqueiam quem foi desativado.

> O que cada perfil vê nas telas é controlado pelo próprio sistema. Com conhecimento técnico, alguém logado poderia ler os dados por fora das telas (isso vale para qualquer sistema que roda só no navegador). As regras do Firebase protegem os usuários, as permissões e as configurações.

---

## Configurar

Edite o arquivo `config.js`:

```js
nomeDaLoja: 'Depósito do Zé',   // aparece no topo e na aba do navegador
armazenamento: 'local',         // 'local' ou 'firebase'
```

---

## Hospedar num site

Qualquer hospedagem de site estático serve. Três caminhos, do mais simples ao mais completo:

**1. Netlify Drop (mais fácil, grátis).** Entre em <https://app.netlify.com/drop>, crie uma conta e arraste a pasta `deposito-bebidas` para a página. Em segundos você recebe um endereço como `https://nome-aleatorio.netlify.app`. Dá pra trocar o nome nas configurações do site.

**2. GitHub Pages (grátis).** Crie um repositório no GitHub, envie os arquivos desta pasta e ative em *Settings → Pages* (branch `main`, pasta raiz). O endereço fica `https://seu-usuario.github.io/nome-do-repositorio/`.

**3. Hospedagem própria (Hostinger, Locaweb, HostGator etc.).** Envie o conteúdo da pasta para `public_html` pelo gerenciador de arquivos ou por FTP.

> **Não coloque arquivos de backup (`backup-deposito-*.json`) dentro da pasta do site.** Eles têm nomes e telefones de clientes e ficariam públicos na internet.

---

## Onde os dados ficam

### Modo local (padrão)

Os dados ficam no navegador do computador que está usando o sistema, num banco interno (IndexedDB). Não precisa de cadastro nem de internet depois que a página carregou.

Cuidados nesse modo:

- **Cada aparelho e cada navegador tem seus próprios dados.** O que você vende no computador não aparece no celular.
- **Se o navegador for limpo ("limpar dados de navegação") ou o computador der problema, os dados se perdem.** Faça backup com frequência em *Configurações → Baixar backup*. O sistema avisa na tela Início quando o último backup tiver mais de 7 dias.

### Modo nuvem (Firebase)

Os dados ficam online, no Firebase (serviço do Google), e aparecem em qualquer computador ou celular onde você entrar com e-mail e senha. Se a internet cair, o sistema continua registrando vendas no aparelho e envia tudo quando a conexão voltar.

**Passo a passo:**

1. Entre em <https://console.firebase.google.com> com uma conta Google e clique em **Criar projeto**. O Google Analytics pode ficar desativado.
2. No menu **Criação → Firestore Database**, clique em **Criar banco de dados**. Escolha o local `southamerica-east1 (São Paulo)` e o **modo de produção**.
3. Ainda no Firestore, abra a aba **Regras**, apague o que estiver lá, cole o conteúdo do arquivo `firestore.rules` e clique em **Publicar**. Isso garante que só quem fez login consegue ver os dados.
4. No menu **Criação → Authentication**, clique em **Vamos começar**, escolha **E-mail/senha**, ative e salve.
5. Na aba **Users** do Authentication, clique em **Adicionar usuário** e crie o **seu** e-mail e senha (o primeiro a entrar vira Dono). As outras pessoas você cria depois, dentro do sistema, em **Configurações → Usuários e permissões**.
6. Clique na engrenagem ⚙ → **Configurações do projeto**. Em **Seus apps**, clique no ícone **Web** (`</>`), dê um nome e registre. Copie os valores do `firebaseConfig` que aparecerem.
7. Cole esses valores no `config.js` e troque o armazenamento:

   ```js
   armazenamento: 'firebase',
   firebase: {
     apiKey: 'AIza...',
     authDomain: 'seu-projeto.firebaseapp.com',
     projectId: 'seu-projeto',
     storageBucket: 'seu-projeto.appspot.com',
     messagingSenderId: '123456789',
     appId: '1:123456789:web:abc123'
   }
   ```

8. Em **Authentication → Configurações → Domínios autorizados**, adicione o endereço do seu site (por exemplo `meu-deposito.netlify.app`).
9. Publique o site de novo com o `config.js` atualizado e entre com o e-mail e a senha criados no passo 5.
10. Para levar os dados do modo local: antes de trocar, use **Baixar backup**; depois de entrar no modo Firebase, use **Restaurar backup**.

> As chaves do `firebaseConfig` não são senhas — elas podem ficar no site. Quem protege os dados são as **regras** do passo 3 e o **login**.

**Custos:** o plano gratuito do Firebase (Spark) tem limites diários de leituras e gravações (na data em que este guia foi escrito, cerca de 50 mil leituras e 20 mil gravações por dia) que atendem bem um depósito pequeno. Cada vez que o sistema é aberto ele lê todos os registros, então, com anos de vendas acumuladas e várias pessoas usando, pode ser preciso passar para o plano Blaze (paga só o que passar do limite). Confira os valores atuais em <https://firebase.google.com/pricing>.

---

## Imagem dos produtos

No cadastro ou na edição de um produto, use **Escolher imagem** (no celular, dá para tirar a foto na hora) ou arraste a foto até o quadro. Para tirar a imagem, use **Remover imagem**. A mudança vale quando você clica em **Adicionar produto** ou **Salvar alterações**.

A foto é reduzida automaticamente (até 400 px) e comprimida antes de salvar, então não pesa o sistema. Ela aparece na lista de produtos, onde dá para clicar para ver em tamanho maior, nos cartões da tela de venda e no carrinho. Produtos sem imagem mostram as iniciais do nome. As imagens entram no backup.

---

## Formas de venda (unidade, grade, meia grade, fardo...)

No cadastro do produto, os valores de cima são os da **unidade**. Em **Formas de venda**, você acrescenta as outras formas em que vende o produto: **Grade**, **Meia grade**, **Fardo**, **Caixa** ou **Outra**, com o nome que quiser. Cada forma tem:
- **Unidades:** quantas unidades ela tem. Ex.: grade com 23.
- **Retirada (R$):** o preço da forma inteira.
- **No local (R$):** opcional. Em branco, usa o mesmo preço da retirada.

Abaixo de cada forma aparece quanto daria vendendo na unidade e o lucro da forma.

**O estoque é sempre contado em unidades.** Vender 1 grade de 23 baixa 23 unidades. Cancelar ou editar a venda devolve as unidades certas. **Onde o estoque aparece, ele vem na maior forma de venda do produto.** A Brahma com grade de 23 e 81 un. mostra "3 grades + 12 un."; uma cerveja com pacote de 12 e 36 un. mostra "3 pacotes". Isso vale nos cartões da Nova venda, na lista de produtos (com as unidades ao lado: "Estoque 3 grades + 12 un. = 81 un. (mín. 1 grade)"), no aviso de estoque para repor do Início e na entrada de estoque. Com menos de uma embalagem fechada, ou num produto sem formas de venda, aparece em unidades ("12 un."). O estoque mínimo continua sendo cadastrado em unidades, mas também aparece na maior forma. No cadastro, embaixo do campo de estoque, aparece quanto aquele número dá na maior forma.

**Entrada de estoque em grade, caixa ou qualquer embalagem.** Clique em **Entrada** no produto e escolha como a mercadoria chegou:
- **Unidades**;
- uma das formas de venda do produto, como **Grade (23 un.)**;
- **Outra embalagem…**, em que você diz quantas unidades tem cada uma. Serve para produtos sem formas cadastradas, ou para uma caixa que você não vende fechada.

A janela mostra a conta antes de confirmar: "Vão entrar 2 × 23 = 46 un. O estoque vai ficar com 2 grades + 12 un. (58 un.)". O valor de custo também pode ser o da embalagem, como o custo de cada grade. O sistema divide pelas unidades e guarda o custo de cada unidade.

Na **Nova venda**, o cartão de um produto com formas de venda mostra um botão para cada forma com o preço, como **Unidade R$ 9,00**, **Meia grade 12 R$ 100,00** e **Grade 23 R$ 190,00**. Clicar no cartão fora dos botões adiciona 1 unidade. Cada forma vira uma linha própria no carrinho, por exemplo "Grade 23 un. · R$ 190,00 cada", com a sua quantidade, desconto e a escolha retirada / no local. Um botão fica apagado quando não há unidades suficientes para aquela forma. A bolinha no cartão mostra quantas unidades do produto já estão no carrinho.

**Buscar pela forma de venda.** Na busca da **Nova venda**, dá para digitar o nome da forma, como `grade`, `meia` ou `fardo`. Aparecem os produtos vendidos daquele jeito, com o botão da forma destacado, e o **Enter** coloca na comanda 1 daquela forma (1 grade, e não 1 unidade). Dá para juntar com o nome do produto: `brahma grade` ou `skol fardo`. Se você chama a forma por um apelido, use o apelido como nome dela no cadastro, e a busca acha por ele. A busca não diferencia maiúsculas nem acentos. A busca da tela **Produtos** e a da lista de **Vendas** também acham pelo nome da forma.

Na venda gravada, no comprovante e nos detalhes, o item aparece como "Brahma 600ml (Grade 23 un.)".

### Baixar o relatório (PDF ou planilha)

Na tela **Relatório**, o botão **⬇ Baixar relatório** abre uma janela com três escolhas:

- **Período:** Hoje, 7 dias, 30 dias, Este mês, Mês passado, Tudo, **Um dia** (escolha a data) ou **Entre datas** (de… até…). Começa no mesmo período que está na tela.
- **Tipo:**
  - **Resumido:** os indicadores (faturamento, lucro bruto e líquido, margem, custo, nº de vendas, ticket médio, descontos, gastos, fiado vendido, recebido e em aberto), formas de pagamento, retirada × consumo no local, por categoria, dia a dia (mês a mês em períodos longos) e os 10 produtos mais vendidos.
  - **Completo (detalhado):** tudo do resumido, mais todos os produtos (com como saíram na retirada e no local), cada venda do período com os itens, cliente, pagamento e situação, os recebimentos de fiado, os gastos pagos, o fiado em aberto por cliente e as vendas canceladas.
- **Formato:**
  - **PDF:** abre no celular e no computador, dá para imprimir ou mandar pelo WhatsApp. Tem o nome do sistema no topo e "Página X de Y" no rodapé.
  - **Planilha (Excel):** arquivo .xlsx que abre no Excel, Google Planilhas, LibreOffice e WPS. Cada parte fica numa aba (Resumo, Por dia, Produtos, Vendas, Itens vendidos, Recebimentos, Gastos, Fiado em aberto, Canceladas), com valores em R$, datas de verdade e o cabeçalho travado. Na aba **Itens vendidos** cada item vem numa linha, com custo, lucro e o valor normal quando o preço foi alterado no carrinho.

A janela mostra, antes de baixar, quantas vendas e quanto de faturamento tem o período escolhido. O arquivo sai com o tipo e as datas no nome (ex.: `relatorio-completo-2026-12-01_a_2026-12-14.pdf`). O faturamento segue a mesma regra da tela: o fiado entra quando é recebido.

**No Relatório**, a tabela **Desempenho por produto** tem as colunas **Retirada** e **No local**. Cada uma mostra quanto saiu em cada forma, como "3× Grade (23 un.)", "1× Meia grade (12 un.)" e "15 un.", com o faturamento de cada linha. Quando o produto não saiu de um dos jeitos, aparece "—". A coluna **Total (un.)** soma tudo em unidades, e o rodapé traz o total da retirada e do consumo no local.

No gráfico **Produtos mais vendidos**, embaixo do nome de cada produto aparece como ele saiu ("1× Grade · 4 un."). A barra é dividida em verde (retirada) e laranja (no local). No computador, parar o mouse em cima mostra o detalhe de cada parte. A exportação CSV traz tudo isso: vendido como, retirada e no local, com o faturamento de cada um.

---

## Retirada e consumo no local

O produto pode ter dois preços: **Venda: retirada** (obrigatório) e **Venda: no local** (opcional). Se o valor no local ficar em branco, o produto custa o mesmo nas duas situações. A lista de produtos mostra o preço no local abaixo do de retirada.

**Cliente da venda: digitar o nome.** O campo do cliente agora é de digitar. Comece a escrever o nome (ou parte do telefone) e escolha na lista, tocando no nome ou usando as setas e o Enter. A lista mostra quem já deve. Se o nome não estiver cadastrado, a própria lista oferece **＋ Cadastrar “nome” como cliente**. O ✕ dentro do campo tira o cliente escolhido.

- **Fiado:** o cliente é obrigatório e precisa ser cadastrado, porque é nele que a conta fica.
- **À vista:** o nome é opcional. Toque em **＋ Colocar o nome do cliente (opcional)**, acima do total, e digite. Se for um cliente cadastrado, a venda fica ligada a ele (e aparece no histórico dele em Clientes). Se não for, dá para usar só o nome nesta venda, sem cadastrar ninguém. O nome aparece no cupom, na lista de vendas, no Caixa do dia e na exportação. Sem nome, a venda continua sendo "Balcão".

**Editar o valor no carrinho.** Na comanda, o valor do item (ex.: "R$ 4,50 un." ou "Grade 23 un. · R$ 190,00 cada") é um botão: toque nele e digite o valor que vai ser cobrado nesta venda. O cadastro do produto não muda. O item alterado fica destacado, com o valor normal riscado ao lado, e o total já é recalculado. Itens que você acrescentar depois na mesma linha entram com o mesmo valor. O desconto do item, se houver, continua valendo em cima do novo valor. Para desfazer, abra de novo e use **Voltar ao valor normal**. Nos detalhes da venda, o item alterado mostra embaixo o valor normal, e o lucro é calculado com o valor cobrado.

**Quantidade digitada.** Na comanda, o número entre o **−** e o **+** é um campo: clique (ou toque) nele e digite a quantidade, como `24`. O número já vem selecionado, então é só digitar por cima. O total muda enquanto você digita. Ao apertar **Enter** ou sair do campo, o sistema confere com o estoque: se não houver o bastante, a quantidade fica no máximo possível e aparece um aviso. Digitar **0** tira o item da comanda, apagar e sair do campo volta para a quantidade de antes, e **Esc** desfaz. Numa linha de grade, a quantidade é de grades (2 = 2 grades = 46 un.).

Na comanda (carrinho), **cada produto** tem a escolha **Retirada | No local**, e o preço daquele produto muda na hora. O produto entra na comanda como retirada. Clicar de novo num produto que já está na comanda soma na mesma linha, na forma que ela já tem: se você passou a Skol para **No local**, os próximos cliques na Skol também entram no local. O cartão do produto mostra o preço da forma em que ele vai entrar. Depois de cada venda, a comanda começa vazia.

A forma de consumo fica gravada em cada item da venda. Nos detalhes, na lista de vendas, no comprovante e na exportação CSV, a venda aparece como **Retirada**, **Consumo no local** ou **Retirada e consumo no local**. Neste último caso, os itens consumidos no depósito vêm marcados com "no local".

Ao editar uma venda, cada item mantém o preço da época enquanto continuar na mesma forma de consumo. Se você mudar a forma de um item durante a edição, ele passa a usar o preço atual do cadastro.

---

## Descontos na venda

- **Desconto por item:** no carrinho, clique em **＋ desconto** no produto e digite o valor em **R$** (há atalhos como R$ 0,50, R$ 1,00 e R$ 2,00). O desconto é só em valor, não em porcentagem. Ele vale para cada unidade do produto, ou para cada grade, fardo etc. quando a linha é dessa forma de venda. Um item de R$ 10,00 com R$ 1,00 de desconto fica R$ 9,00 cada, e as unidades adicionadas depois já entram com esse preço. Ao editar uma venda antiga que tinha desconto em %, ele aparece convertido no valor equivalente.
- **Desconto geral:** campo abaixo do subtotal, para abater um valor da venda inteira. Ele é aplicado depois dos descontos nos itens.

Os descontos aparecem no comprovante, nos detalhes da venda e no relatório. O lucro já é calculado com eles.

---

## Editar uma venda já feita

Em **Vendas**, clique na venda e depois em **Editar venda**. Ela volta para o carrinho com os itens, as quantidades, os descontos, a forma de pagamento e o cliente. Altere o que precisar e clique em **Salvar alterações**.

- O estoque é ajustado pela diferença: os itens tirados voltam ao estoque e os novos saem dele.
- Os itens que já estavam na venda mantêm o preço da época, mesmo que o produto tenha mudado de preço depois.
- A venda mantém o número e a data originais. Cada alteração fica registrada nos detalhes, com o total e os itens de antes.
- Se uma venda fiado já recebeu algum pagamento, o tipo e o cliente ficam travados, e o novo total não pode ser menor que o valor já recebido.
- Para desfazer a venda inteira, use **Cancelar venda**.

---

## Fiado no faturamento e no lucro

Uma venda fiado só entra no **faturamento** e no **lucro** quando o dinheiro é recebido, na data do recebimento. Se o cliente pagar só uma parte, entra a parte paga e o lucro proporcional: recebeu metade da compra, entra metade do valor e metade do lucro.

- Na tela **Início**, o cartão **Faturado hoje** mostra à parte quanto foi vendido no fiado no dia.
- No **Relatório**, **Nº de vendas**, **Ticket médio** e **Descontos dados** continuam contando todas as vendas feitas no período, inclusive as fiado.
- Nos gráficos de forma de pagamento, o dinheiro que veio do fiado aparece como **Fiado recebido**.
- O **Caixa do dia** não mudou: ele já mostrava o fiado vendido e o fiado recebido separados.

---

## Gastos

Na tela **Gastos** você lança as despesas do depósito, como aluguel, luz, funcionários e compras na distribuidora:

- **Já paguei:** o gasto entra na data escolhida, com a forma de pagamento. Gastos em dinheiro aparecem no **Caixa do dia** e são descontados do dinheiro da gaveta.
- **Conta a pagar:** fica em aberto até o vencimento. Contas vencidas aparecem em vermelho, com aviso na tela Início e um número no menu. O botão **Pagar** registra o pagamento.

O sistema calcula o **lucro líquido** (lucro das vendas menos os gastos pagos), que aparece na tela Gastos, na Início e no Relatório. As categorias sugeridas ficam em `js/state.js` → `EXPENSE_CATEGORIES`.

---

## Cupom: imprimir ou compartilhar

- Logo depois de finalizar uma venda, o aviso mostra os botões **Imprimir** e **Compartilhar**. A venda também pode ser impressa ou compartilhada depois, em **Vendas →** clique na venda **→ Imprimir cupom** ou **Compartilhar**. A janela de compartilhar também tem o botão **Imprimir**.
- O cupom traz cada item com a **quantidade × valor unitário** e o total do item, por exemplo "2 x R$ 4,50 = R$ 9,00". Para uma grade, aparece "1 x R$ 190,00". Depois vêm os descontos, o total, a forma de pagamento (com troco, se houver) e a frase "Não é documento fiscal". Numa venda para pagar depois, o pagamento aparece como **Em aberto** (e não "fiado"), com quanto já foi pago e quanto falta; depois de paga toda, aparece **Quitada**.
- **Imprimir no computador** abre direto a janela de impressão, e só o cupom é impresso. A largura se ajusta ao papel: bobina de 58 mm, de 80 mm ou folha comum. Escolha a impressora e o tamanho do papel nessa janela.
- **Imprimir no celular** abre a pergunta "Escolha como imprimir", com o cupom à vista e duas opções:
  - **Imagem do cupom**, a mais segura no celular. Gera uma imagem do cupom na largura da bobina de 80 mm e abre o compartilhar do celular. Para impressora térmica Bluetooth, escolha o aplicativo da impressora. Dá também para mandar no WhatsApp, usar **Imprimir** do celular ou salvar. Se o aparelho não tiver esse compartilhar, a imagem é salva.
  - **Impressão do celular**, a impressão do Android ou do iPhone. Funciona com impressoras Wi-Fi ou quando a impressora tem o serviço de impressão instalado no celular.
- O mesmo vale para o **extrato** do cliente.
- **Na prévia do Claude**, a impressão direta é bloqueada pelo próprio Claude. Por isso, lá o botão **Imprimir** sempre abre essa pergunta, e a **Imagem do cupom** é salva.
- **Compartilhar** envia o mesmo comprovante em texto pelo WhatsApp (se o cliente tiver telefone cadastrado, o número já vem preenchido), pelo compartilhar do celular ou copiando o texto.
- **Extrato do cliente:** na tela **Fiado**, **Enviar extrato** manda a lista de compras em aberto (com o que falta de cada uma) e o total em aberto, sem a lista de pagamentos. O extrato não usa a palavra "fiado": o título é "Extrato — Nome do cliente".
- **Imprimir o extrato:** em **Fiado → Detalhes** do cliente, use **Imprimir extrato**. A janela de enviar extrato também tem o botão **Imprimir**. O extrato impresso mostra cada compra em aberto com os itens (quantidade × valor unitário), o total da compra, quanto já foi pago e quanto falta. No fim vem o total em aberto. Ele sai no mesmo papel de bobina ou folha do cupom e, como o extrato enviado, não traz a lista de pagamentos.

## Cancelar uma venda fiado

Na tela **Fiado**, clique em **Detalhes** no cliente. Cada compra em aberto tem o botão **Cancelar**. Depois de confirmar, os produtos voltam para o estoque e a janela do cliente abre de novo, já atualizada. Também dá para cancelar em **Vendas →** clique na venda **→ Cancelar venda**.

Se a compra já tinha recebido algum pagamento, o valor continua registrado no caixa. O aviso de confirmação lembra disso, para você devolver ao cliente se for o caso.

---

## Backup

Em **Configurações**:

- **Baixar backup** gera um arquivo `.json` com tudo: produtos, clientes, vendas, recebimentos e gastos.
- **Restaurar backup** substitui todos os dados atuais pelos do arquivo. Serve também para passar os dados para outro computador ou para o modo Firebase.
- **Apagar todos os dados** limpa o sistema (útil depois de testar).

As telas **Vendas**, **Caixa do dia**, **Gastos** e **Relatório** também têm **Exportar CSV**, que abre no Excel ou no Google Planilhas.

---

## Personalizar

- **Nome e logo da loja:** dentro do sistema, em **Configurações → Nome e logo do sistema** (só administradores). Dá para trocar o nome, colocar uma imagem no lugar dele e escolher se o nome aparece junto. Fica salvo com os dados e entra no backup. O `config.js` → `nomeDaLoja` é só o nome padrão.
- **Logo da tela de entrada:** troque o arquivo `assets/logo-md-sistemas.png` por outro com o mesmo nome (de preferência PNG com fundo transparente).
- **Cores:** `css/styles.css`, no início do arquivo (`--amber` é a cor principal, `--ink` a cor do texto).
- **Categorias sugeridas no cadastro:** `js/state.js` → `DEFAULT_CATEGORIES`.
- **Cores das formas de pagamento nos gráficos:** `js/state.js` → `METHOD_COLORS`.

---

## Atalhos

- **F2** abre uma nova venda de qualquer tela.
- Na busca da venda, **Enter** adiciona o primeiro produto da lista.
- **Esc** fecha janelas.

---

## No celular

O sistema se ajusta sozinho quando é aberto num celular (ou numa tela estreita):

- **Menu de baixo** com Início, Vendas, **Vender** (botão em destaque), Fiado e **Mais**. O **Mais** abre as outras telas (Caixa, Gastos, Produtos, Clientes, Relatório e Configurações) e o botão **Sair**. Uma bolinha vermelha avisa quando algo lá dentro pede atenção.
- **Barra do carrinho:** durante uma venda, mostra a quantidade de itens e o total, com o botão **Ver carrinho**. Ela também aparece se você sair da tela de venda com itens no carrinho.
- **Produtos em duas colunas** na venda, e carrinho compacto.
- **Tabelas viram cartões**, sem precisar arrastar para os lados.
- **Formulários de cadastro** (produto, cliente e gasto) ficam fechados até você tocar em **＋ Novo**, para a lista aparecer primeiro.
- **Janelas abrem de baixo para cima**, ao alcance do polegar.
- **Campos maiores**, que não fazem o iPhone dar zoom, e **o teclado não abre sozinho**.

**Usar como aplicativo:** no celular, abra o site e escolha **Adicionar à tela inicial** (no iPhone, pelo botão de compartilhar do Safari; no Android, pelo menu do Chrome). O sistema ganha um ícone e abre em tela cheia, como um aplicativo. O ícone e o nome ficam em `manifest.webmanifest` e `assets/icon-*.png`.

---

## Navegadores

Funciona nas versões atuais do Chrome, Edge, Firefox e Safari, no computador e no celular.
