---
title: "Revisão: fundamentos de redes de computadores"
slug: "revisao-redes-de-computadores"
date: '2026-10-26T13:00:00-03:00'
draft: false
description: "Uma revisão de redes do cabo ao Kubernetes: Ethernet, VLANs, IP, roteamento, NAT, TCP, DNS, TLS, firewalls, túneis, o caminho completo de um pacote e vinte perguntas pra se testar. Fecha com redes avançadas: o que um engenheiro especialista precisa saber pra montar redes resilientes, do spine-leaf ao MPLS, anycast, multi-cluster e redes de IA."
tags:
- redes
- linux
minute: 95
---

Este é o irmão do [Revisão: fundamentos de armazenamento](/2026/10/26/revisao-fundamentos-de-armazenamento/), com a mesma proposta: o texto que eu gostaria de ter lido quando precisei revisar redes de verdade, subindo a pilha inteira. Começa no cabo, passa por switching, IP, roteamento e TCP, chega ao Kubernetes e ao caminho completo de um pacote, e fecha com redes avançadas: o que um engenheiro especialista precisa saber pra montar redes resilientes. É longo de propósito: a graça de redes é que tudo se conecta, literalmente.

O texto tem duas metades, e vale saber disso antes de começar. A primeira é o mapa: como um pacote sai da sua máquina e chega ao destino, camada por camada, quase sempre por um caminho só (um gateway, um link, um servidor). A segunda mostra o que existe por baixo das redes que não podem parar: cada ponto único da primeira metade vira um par, cada par cria um problema novo, e cada problema novo tem sua sigla. Ao longo da primeira metade, deixei avisos curtos onde a versão de livro esconde essa outra camada; se for a sua primeira leitura, pode pular os avisos e voltar a eles depois.

## O problema que redes resolvem

Duas máquinas que não compartilham memória precisam conversar através de um meio que perde, atrasa, duplica e embaralha mensagens. É isso. Todo o resto, cada protocolo com sigla pomposa, é engenharia pra fingir que esse canal caótico é um fio confiável.

Pra organizar a conversa, o mundo usa modelos em camadas, e aqui vale um esclarecimento logo de cara: o modelo OSI, com suas sete camadas, é vocabulário, não realidade. Todo mundo fala "problema de camada 2" ou "balanceador L7", e você precisa entender a referência, mas a internet real roda o modelo TCP/IP, mais enxuto: enlace, rede, transporte e aplicação. Use o OSI como dicionário e o TCP/IP como mapa.

A ideia que amarra as camadas é o encapsulamento, e a melhor analogia é postal: sua mensagem é uma carta, que vai dentro de um envelope com endereço (o segmento TCP vira pacote IP), que vai dentro de um malote da transportadora (o frame Ethernet). Cada camada só lê o seu envelope e não abre o de dentro. O carteiro não lê sua carta; o switch não lê seu HTTP.

## Camada física: o cabo, a fibra e o ar

Tudo começa com um sinal num meio. No cobre, os pares trançados têm categorias que definem o teto: Cat5e aguenta 1 Gbps, Cat6 chega a 10 Gbps em distância curta, Cat6a sustenta 10 Gbps nos 100 metros. Na fibra, a divisão importante é multimodo (LED, barata, algumas centenas de metros, a fibra do datacenter) contra monomodo (laser, quilômetros ou dezenas deles, a fibra que atravessa a cidade). E quem conecta a fibra ao equipamento são os transceivers: SFP pra 1 Gbps, SFP+ pra 10, QSFP pra 40 e 100. A regra de bolso é que velocidade e alcance brigam entre si, e o preço arbitra a briga.

Dois detalhes dessa camada rendem chamados até hoje. O primeiro é o duplex: full duplex é conversa de telefone (os dois falam ao mesmo tempo), half duplex é walkie talkie. A autonegociação acerta isso sozinha quase sempre, mas quando um lado está travado em full e o outro cai pra half, nasce o clássico duplex mismatch: o link funciona, e funciona mal, com erros e colisões que só o `ethtool` revela.

O segundo é o WiFi, que merece humildade: é um meio compartilhado, half duplex por natureza (todo mundo no mesmo ar), cheio de interferência de vizinho, de parede e de forno microondas. O "300 Mbps" da caixa do roteador é a velocidade teórica da modulação em condições de laboratório; divida pelo número de vizinhos, obstáculos e pela própria física, e entenda por que nunca vira 300 de verdade. Rede séria é cabo; WiFi é conveniência.

## Ethernet e switching: a camada 2

Dentro de uma rede local, quem identifica as máquinas é o endereço MAC, aqueles 48 bits gravados na placa, e a unidade de conversa é o frame Ethernet: MAC de destino, MAC de origem, tipo, dados e uma soma de verificação.

O switch é um carteiro que aprende de tanto entregar. Ele mantém uma tabela (a tabela MAC, ou CAM) associando cada endereço à porta onde ele foi visto pela última vez. Quando chega um frame pra um MAC que ele conhece, entrega direto na porta certa. Quando não conhece, faz flooding: manda pra todas as portas e espera que o dono responda, o que de quebra ensina a tabela. É o porteiro novo gritando o nome no saguão até alguém levantar a mão.

Daqui saem dois conceitos de prova e de plantão: cada porta de switch é seu próprio domínio de colisão (por isso colisão virou assunto de museu junto com os hubs), mas o switch inteiro é um único domínio de broadcast: um frame de broadcast chega a todo mundo. E broadcast é o ingrediente do desastre mais famoso da camada 2: o loop. Frames Ethernet não têm TTL, não envelhecem, não morrem. Se existir um caminho em círculo entre switches, cada broadcast circula pra sempre e se multiplica a cada volta, a famosa broadcast storm, e é assim que um cabo a mais, espetado por boa intenção, derruba o prédio inteiro. O STP (Spanning Tree Protocol) existe pra isso: os switches conversam, elegem uma árvore sem ciclos e bloqueiam as portas redundantes, sacrificando caminhos em nome da sobrevivência.

E quando você quer de propósito dois cabos entre os mesmos equipamentos, por banda ou por redundância, o jeito certo é a agregação de links: LACP no switch, bonding no Linux. Os dois lados combinam que aquele par de cabos é um link lógico só, sem loop e sem storm.

## VLANs

VLAN é a resposta pra uma pergunta simples: por que comprar três switches se um dá conta ? Uma VLAN é um switch lógico dentro do físico: a porta do financeiro na VLAN 10 e a do visitante na VLAN 20 estão no mesmo hardware e em redes completamente separadas, cada uma com seu próprio domínio de broadcast.

Portas têm dois modos. A porta access pertence a uma VLAN só e o dispositivo pendurado nela nem sonha que VLANs existem. A porta trunk carrega várias VLANs ao mesmo tempo, marcando cada frame com uma etiqueta 802.1Q que diz "este frame é da VLAN 10": é o corredor entre switches, com cada malote etiquetado. E existe a VLAN nativa, a que viaja pelo trunk sem etiqueta, uma exceção histórica que é fonte clássica de confusão e de ataques de VLAN hopping quando mal configurada.

O lembrete que separa júnior de sênior: VLAN segmenta, mas não protege sozinha. Separar as redes é o primeiro passo; quem decide se a VLAN 20 pode falar com a 10 é o firewall ou a ACL no roteador entre elas.

## IP: endereço, máscara e CIDR

Esta seção é o LBA do texto de redes: a base sobre a qual tudo em cima é convenção. Um endereço IPv4 são 32 bits, e a máscara divide esses bits em duas partes: o prefixo diz qual é a rede, o resto diz qual é o host. A notação CIDR resume tudo: 10.0.0.0/24 significa "os primeiros 24 bits são a rede", sobrando 8 bits pra hosts.

O cálculo de subrede que todo mundo precisa fazer de cabeça pelo menos uma vez: num /24, são 256 endereços, dos quais o primeiro (10.0.0.0) é o endereço da rede e o último (10.0.0.255) é o broadcast, sobrando 254 pra hosts. Diminuiu o prefixo, dobrou a rede; aumentou, dividiu. Um /25 tem 126 hosts úteis, um /30 tem 2 (e por isso vive em links ponto a ponto), um /16 tem 65 mil e pouco.

Algumas faixas têm dono reservado e aparecem o tempo todo: as privadas da RFC 1918 (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16), que não existem na internet; o loopback 127.0.0.0/8, que é você falando com você mesmo; o link local 169.254.0.0/16, que é a máquina gritando "o DHCP não me respondeu"; e o 100.64.0.0/10 do CGNAT, que é o seu provedor economizando IPs (já chego lá).

E a regra de ouro que decide o destino de cada pacote que sai da sua máquina: se o destino está na minha subrede (comparando com a máscara), entrego direto; se não está, mando pro gateway padrão e o problema passa a ser dele. Metade dos "não pinga" da vida é essa regra sendo aplicada sobre uma máscara errada.

## ARP: o encontro entre L2 e L3

Há um abismo entre "quero falar com 10.0.0.5" e "mande este frame pro MAC tal": o IP é o nome da pessoa, o MAC é o apartamento onde ela mora. O ARP é o porteiro que atravessa esse abismo: a máquina grita em broadcast "quem tem o IP 10.0.0.5 ?" e o dono responde "eu, e meu MAC é este". A resposta vai pro cache ARP (visível com `ip neigh`), porque gritar no saguão a cada pacote seria constrangedor.

Duas notas que valem ouro. O ARP gratuito é a máquina anunciando o próprio endereço sem ninguém perguntar, e é assim que failover de VIP funciona: o servidor que assume o IP virtual grita "este IP agora mora aqui" e os switches atualizam as tabelas na hora. E o lado sombrio: como o ARP não tem autenticação nenhuma, qualquer um pode responder "o 10.0.0.1 sou eu" e virar o homem no meio. Chama ARP spoofing, e é o motivo de redes sérias usarem proteções como dynamic ARP inspection.

## IPv6

O IPv4 tem 4 bilhões de endereços, e o planeta tem mais gente que isso com três dispositivos cada. O IPv6 resolve com 128 bits, um número que dispensa comparações criativas: dá pra endereçar cada grão de areia e sobra. Por que demorou tanto ? Porque o NAT deu sobrevida ao v4 e porque migração de infraestrutura só acontece quando dói.

A notação assusta menos do que parece: oito grupos hexadecimais, com duas abreviações (zeros à esquerda somem, e a maior sequência de grupos zerados vira `::` uma única vez). A subrede padrão de qualquer LAN é /64, gigante de propósito: a metade final do endereço identifica o host, e sobra espaço pra técnicas de privacidade.

O dia a dia muda em três pontos. A autoconfiguração: com SLAAC, o roteador anuncia o prefixo e cada host monta o próprio endereço sozinho, sem servidor DHCP (o DHCPv6 existe pra quem quer controle central, e na prática convivem). O vizinho: o ARP foi aposentado pelo NDP, que faz o mesmo papel sobre ICMPv6, com mensagens de descoberta de vizinho e de roteador. E o fim do NAT como regra: no IPv6 cada host tem endereço global e o modelo ponta a ponta volta a valer, com as redes rodando dual stack (v4 e v6 juntos) durante a transição, que já dura décadas.

E a pegadinha de segurança que merece destaque: como os hosts voltam a ser endereçáveis diretamente, o firewall precisa existir de verdade no v6. É assustadoramente comum a equipe caprichar nas regras do IPv4 e deixar o IPv6 escancarado na mesma interface, protegendo a porta da frente com a janela aberta.

## Roteamento

Um roteador vive de uma pergunta: pra onde mando este pacote ? A resposta mora na tabela de rotas, e a regra de desempate é o longest prefix match: entre todas as rotas que cobrem o destino, vence a mais específica. Se existe uma rota pra 10.1.0.0/16 e outra pra 10.1.2.0/24, um pacote pra 10.1.2.7 segue a segunda. A rota default (0.0.0.0/0) é a menos específica de todas: o "qualquer outra coisa, manda pra lá".

Rotas estáticas são escritas à mão e funcionam até a topologia mudar. Em redes de verdade, protocolos dinâmicos fazem os roteadores conversarem: o OSPF dentro de casa (todos os roteadores da empresa aprendem os caminhos internos e recalculam sozinhos quando um link cai; nas operadoras, o mesmo papel costuma ser do IS-IS, um primo com a mesma lógica) e o BGP entre casas. E "entre casas" aqui é literal: a internet é uma federação de Sistemas Autônomos (AS), cada um com seu número, cada um dono da própria rede, anunciando aos vizinhos "estes prefixos moram aqui ou passam por aqui". Não existe autoridade central roteando a internet; existe um acordo de vizinhos, com contratos comerciais por baixo.

E como todo acordo de vizinhos, confia demais. Quando um AS anuncia por engano prefixos que não são dele, o tráfego do mundo inteiro pode desviar pra dentro de uma rede que não esperava por ele: são os vazamentos de BGP, e a história está cheia deles, de um provedor pequeno engolindo o YouTube mundial em 2008 a vazamentos que redirecionaram tráfego de nuvens inteiras. Meia internet caindo por causa de uma linha de configuração errada num lugar que você nunca ouviu falar: bem vindo ao BGP.

Um aviso pra segunda metade: "OSPF dentro, BGP entre" é a versão de livro. Os grandes datacenters rodam BGP dentro de casa também, em cada cabo; a escolha entre caminhos de custo igual (ECMP), o tempo que a rede leva pra perceber que um vizinho morreu e a defesa contra os vazamentos (RPKI e filtros) são assuntos inteiros, tratados em redes avançadas.

Fechando a camada: o TTL. Cada pacote IP nasce com um contador que cada roteador decrementa; chegou a zero, o pacote morre e o roteador avisa a origem via ICMP. É o que impede um pacote de rodar em círculo pra sempre quando alguém cria um loop de rota, e é o truque que o traceroute explora pra mapear o caminho, mandando pacotes com TTL 1, 2, 3 e colecionando os avisos de óbito.

## NAT

O NAT (Network Address Translation) é a gambiarra mais bem sucedida da história das redes. A ideia: o roteador reescreve endereços dos pacotes que passam por ele, mantendo uma tabela de tradução pra lembrar quem é quem. No SNAT (source NAT), ele troca o endereço de origem: é o masquerade do seu roteador de casa, onde dezenas de dispositivos com IP privado saem pro mundo vestindo o único IP público, diferenciados pela porta. No DNAT (destination NAT), troca o destino: é o port forwarding, "o que chegar na porta 8080 entrega pro servidor interno tal".

O NAT salvou o IPv4 da exaustão por décadas, e cobrou um preço filosófico: quebrou o modelo ponta a ponta. Atrás de NAT, sua máquina consegue iniciar conversas, mas não consegue receber nenhuma, porque ninguém de fora sabe te endereçar. Todo o sofrimento de VoIP, jogos e P2P com "abrir porta", STUN e TURN é consequência direta disso. E a tabela de tradução é estado vivo: cada conexão ocupa uma entrada com timeout, e conexões longas e silenciosas podem ser esquecidas pela tabela e morrer "presas", o motivo clássico de sessões SSH ociosas caírem e de keepalives existirem.

O capítulo final é o CGNAT: o provedor sem IPs suficientes coloca NAT em cima do seu NAT, usando a faixa 100.64.0.0/10 entre a sua casa e a rua. O IP "público" do seu roteador não é público coisa nenhuma, é compartilhado com o quarteirão. É por isso que abrir porta em casa não funciona no seu provedor, e é mais um empurrão na direção do IPv6.

## Transporte: TCP e UDP

Chegamos ao coração do texto. As camadas de baixo entregam pacotes de uma máquina a outra; a camada de transporte entrega dados de um processo a outro, e a diferença é tudo.

O endereço completo de uma conversa é a tupla de cinco elementos: protocolo, IP de origem, porta de origem, IP de destino, porta de destino. É ela que permite seu navegador manter dez abas pro mesmo site sem misturar os bytes: mesmo destino, portas de origem diferentes, conexões diferentes. O socket é a ponta dessa conversa dentro do sistema operacional.

### TCP: a transportadora com protocolo de entrega

O TCP pega o canal caótico lá do começo do texto (que perde, atrasa, duplica e embaralha) e entrega ao programa uma ilusão impecável: um fluxo de bytes confiável e ordenado. O preço é burocracia, e vale conhecer cada carimbo.

A conexão nasce com o handshake de três vias: SYN ("quero conversar, meus números começam aqui"), SYN+ACK ("aceito, os meus começam aqui"), ACK ("fechado"). Três viagens antes do primeiro byte útil, o que já explica por que latência importa tanto.

Cada byte enviado tem número de sequência, e o receptor confirma com ACKs o que chegou. O que não for confirmado em tempo hábil é retransmitido. Sobre isso roda a janela deslizante: o remetente pode ter um volume limitado de bytes "no ar" sem confirmação, e a janela desliza conforme os ACKs chegam.

Aqui mora uma distinção de entrevista: controle de fluxo não é controle de congestionamento. O controle de fluxo protege o receptor: ele anuncia na janela quanto buffer tem livre, "não me mande mais do que isso". O controle de congestionamento protege a rede: o remetente tateia quanto o caminho aguenta, começando devagar (slow start, dobrando a cada rodada) e ajustando com algoritmos que evoluíram décadas: o CUBIC, padrão no Linux, trata perda como sinal de congestionamento; o BBR, do Google, modela a banda e o RTT do caminho e se importa menos com perda. A janela efetiva é sempre o menor entre os dois limites.

E a morte da conexão tem ritos: o encerramento educado é a troca de FINs dos dois lados; o grosseiro é um RST ("esquece, acabou"). Quem fecha primeiro ainda carrega o estado TIME_WAIT por um tempo (duas vezes o tempo máximo de vida de um segmento), de plantão pra pacotes atrasados não contaminarem uma futura conexão que reutilize a mesma tupla. Milhares de TIME_WAIT num servidor não são vazamento: são o rastro normal de quem abre e fecha conexões demais, e o remédio costuma ser keep alive e pooling, não sysctl heroico.

### UDP: o cartão postal

O UDP é a ausência de tudo isso, e essa é a proposta: sem conexão, sem confirmação, sem ordem, sem retransmissão. Um cabeçalho mínimo e o pacote vai. Parece pior até você perceber que, pra certas cargas, a burocracia do TCP atrapalha: numa chamada de voz ou num jogo, um pacote atrasado é inútil (o momento passou), e retransmitir só aumenta o jitter. DNS usa UDP porque a pergunta cabe num pacote e repetir a pergunta é mais barato que manter conexão. Voz, vídeo ao vivo e jogos usam UDP porque preferem perder um quadro a congelar esperando.

### QUIC: o TCP reescrito por cima do UDP

O QUIC, base do HTTP/3, é o que acontece quando o Google decide que esperar o TCP evoluir custa caro demais: um transporte completo (confiável, com fluxos, com TLS embutido) implementado sobre UDP, no espaço de usuário. Dois ganhos grandes: o handshake de transporte e o de criptografia se fundem (menos viagens pra começar), e os fluxos são independentes, eliminando o head of line blocking do TCP, onde um único pacote perdido travava todos os streams que dividiam a conexão. De quebra, evoluir o protocolo virou atualizar o navegador, sem esperar dez anos de kernels e middleboxes.

## Latência, banda, throughput, jitter e perda: as réguas da rede

A seção gêmea das réguas de IOPS do texto de armazenamento. Cinco medidas, cinco significados, e confundir qualquer par é diagnóstico errado na certa:

Latência é o tempo de ida e volta de um pacote, o RTT. Banda é a capacidade nominal do link, o tamanho do cano. Throughput é o que de fato atravessa, que é sempre menor que o cano. Jitter é a variação da latência, o que mais incomoda em voz e vídeo. E perda é a fração de pacotes que simplesmente não chega.

O caminhão de fitas atravessando o país continua valendo aqui: throughput gigantesco, latência de dois dias. E a relação entre as réguas tem até fórmula: o BDP (bandwidth delay product), banda vezes RTT, diz quantos bytes precisam estar "no ar" pra encher o cano. Um link transatlântico de 1 Gbps com 100 ms de RTT precisa de 12,5 MB em trânsito o tempo todo; se a janela TCP não chega lá, uma conexão sozinha jamais enche o link, não importa a banda contratada. É por isso que ferramentas de transferência séria abrem conexões paralelas.

A perda merece respeito especial: 1% de perda parece inofensivo e destrói o throughput do TCP, porque cada perda é lida como congestionamento e corta a janela, que leva rodadas inteiras pra crescer de novo. E o vilão moderno é o bufferbloat: equipamentos com buffers gordos demais que, sob carga, trocam perda por fila, e a latência explode de 20 pra 2000 ms com a banda "sobrando". A rede não está lenta, está enfileirada, e quem denuncia é o ping durante um upload pesado.

E o localhost ? Dois processos na mesma máquina conversando por TCP via 127.0.0.1 não ficam presos à velocidade da placa de rede: esse tráfego passa pela interface de loopback (`lo` no Linux, `lo0` no macOS), uma interface virtual implementada em software pelo kernel, que nunca encosta na NIC física. Por isso ela não tem velocidade nominal, ao contrário do 1 Gbps negociado de uma Ethernet: não existe meio físico nem taxa negociada, os bytes só atravessam a pilha TCP/IP do kernel e são copiados de um buffer para outro dentro da memória. Isso não significa banda infinita, e sim banda limitada pelos recursos do host (*resource-bound bandwidth*): CPU para processar a pilha, largura de banda e latência da memória, eficiência de cache, as cópias entre buffers, o scheduler e a disputa com os outros processos. Como depende de tudo isso, o número varia até dentro do mesmo teste: num benchmark meu no macOS, o loopback chegou a uns 65 Gbps de pico e estabilizou perto de 45 Gbps. O jeito de saber é medir, com `iperf3 -s` num terminal e `iperf3 -c 127.0.0.1` no outro, olhando ao mesmo tempo o throughput e o consumo de CPU, porque é ela que costuma bater no teto primeiro.

## MTU, fragmentação e PMTUD

Todo link tem um tamanho máximo de pacote, o MTU, e o padrão do Ethernet é 1500 bytes. O TCP deriva daí o MSS, o máximo de dados úteis por segmento. Datacenters às vezes usam jumbo frames de 9000 pra reduzir overhead, e todo túnel (VPN, VXLAN, qualquer encapsulamento) rouba alguns bytes do MTU, porque envelope dentro de envelope ocupa espaço.

O problema clássico nasce assim: um pacote de 1500 precisa atravessar um trecho com MTU menor (por causa de um túnel no caminho, por exemplo). Como todo pacote moderno viaja com a flag de "não fragmente", o roteador do trecho estreito descarta e devolve um aviso ICMP: "não coube, o máximo aqui é tanto". A origem ajusta e segue. Esse mecanismo é o PMTUD, descoberta do MTU do caminho, e ele funciona lindamente até algum firewall no caminho bloquear ICMP achando que é segurança.

Aí nasce o blackhole de PMTUD, um dos bugs mais desorientadores da rede: ping funciona (pacotes pequenos), SSH conecta (handshake é pequeno), e a transferência trava na hora de passar dado de verdade (pacotes grandes somem sem aviso, porque o aviso era justamente o ICMP bloqueado). Guarde esse sintoma: "conecta mas trava ao transferir" é MTU até prova em contrário.

## DHCP

Ninguém configura IP à mão em escala, e o DHCP é o cartório que distribui os endereços. O fluxo tem até acrônimo: DORA. Discover (a máquina nova grita em broadcast "existe um servidor DHCP aí ?"), Offer (o servidor oferece um endereço), Request (a máquina pede formalmente aquela oferta), Ack (o servidor lavra o contrato). O contrato é o lease, com prazo de validade e renovação automática na metade do prazo, e vem com as cláusulas que fazem a rede funcionar: gateway, servidores DNS, domínio.

Como o Discover é broadcast e broadcast não cruza roteador, redes com várias subredes usam o DHCP relay: o roteador local repassa o pedido ao servidor central, carimbando de qual subrede veio, pra oferta sair da faixa certa.

E o problema clássico: o servidor DHCP clandestino. Alguém pluga um roteadorzinho doméstico na rede da empresa, com o DHCP dele ligado, e ele passa a responder mais rápido que o servidor oficial, distribuindo gateway errado pra metade do escritório. O sintoma é surreal ("metade da sala perdeu a rede, a outra metade está normal") e a caça envolve descobrir o MAC do impostor. Switches decentes têm DHCP snooping exatamente pra isso.

## DNS

O DNS é o sistema distribuído mais bem sucedido do mundo: uma árvore de delegações onde ninguém sabe tudo e todo mundo sabe a quem perguntar. No topo, os servidores raiz sabem quem cuida de cada TLD (.com, .br). Cada TLD sabe quem é o autoritativo de cada domínio. E o autoritativo responde de verdade pelos nomes do domínio. Quem percorre essa árvore por você é o resolver recursivo (o do provedor, o 8.8.8.8, o da sua rede), que pergunta de cima pra baixo e guarda tudo em cache.

Os registros são o vocabulário: A aponta nome pra IPv4, AAAA pra IPv6, CNAME é apelido pra outro nome, MX diz quem recebe o email, TXT carrega texto livre (e meia infraestrutura de verificação do mundo, de SPF a provas de propriedade), NS delega a zona, SOA descreve a zona, PTR faz o caminho inverso (IP pra nome), SRV aponta serviço e porta.

Cada resposta viaja com um TTL, e há cache respeitando esse TTL em todas as camadas: no resolver, no sistema operacional, no navegador. Daí o segredo que desfaz um mito: "propagação de DNS" não existe. Ninguém empurra nada pra lugar nenhum; o que existe é o mundo esperando os caches expirarem. Migração decente baixa o TTL dias antes, troca o registro, e sobe o TTL depois.

No Linux, a resolução local tem suas próprias camadas: o `/etc/hosts` atropela tudo, o `resolv.conf` aponta o resolver, e o systemd-resolved coloca um cache local no meio (com o resolv.conf virando um stub apontando pra 127.0.0.53, detalhe que já confundiu muito diagnóstico).

Duas siglas de modernização em uma frase cada: DoT e DoH cifram a pergunta DNS (em TLS puro ou dentro de HTTPS), escondendo do caminho o que você resolve; DNSSEC assina as respostas, garantindo que ninguém as adulterou (autenticidade, não sigilo).

E sim, o meme "it's always DNS" tem base real, e a última das vinte perguntas explica o porquê.

## HTTP e TLS

Subindo à aplicação, o HTTP evoluiu guiado por um inimigo só: a viagem desperdiçada. O HTTP/1.1 trouxe o keep alive (reusar a conexão TCP em vez de abrir uma por requisição), mas dentro dela as requisições ainda andam em fila. O HTTP/2 multiplexou: várias requisições simultâneas na mesma conexão, cada uma num stream. Resolveu a fila do HTTP e esbarrou na fila do TCP (um pacote perdido trava todos os streams, o tal head of line blocking). O HTTP/3 resolve mudando o chão: roda sobre QUIC, onde cada stream sofre sozinho.

O TLS é a camada que transforma HTTP em HTTPS, e o essencial cabe em quatro ideias. O handshake: cliente e servidor negociam versões e cifras, o servidor se apresenta, e os dois derivam chaves de sessão (com troca de chaves efêmeras, de modo que nem gravar o tráfego hoje ajuda a decifrar a gravação amanhã). O certificado: o documento que liga um nome público a uma chave, assinado por uma autoridade. A cadeia de confiança: seu sistema confia em poucas autoridades raiz, que assinam intermediárias, que assinam o certificado do site; validar é subir a cadeia até um nome conhecido. E o SNI: logo no início do handshake, o cliente declara qual host quer, permitindo que um mesmo IP sirva dezenas de sites com certificados diferentes, e sendo, de quebra, o último pedaço em claro que um observador vê (o ECH está fechando essa fresta). Quando é o servidor que exige certificado do cliente também, o nome é mTLS, o crachá dos dois lados, padrão em comunicação entre serviços.

O que um proxy no caminho enxerga depende de onde ele corta: um proxy que só repassa bytes vê endereços, portas e o SNI, e nada do conteúdo; um proxy que termina TLS (o balanceador L7, o CDN) vê tudo, porque a conexão segura termina nele e outra começa dali pro backend. Inspeção corporativa de HTTPS é exatamente isso: a empresa instala a própria autoridade nas máquinas e o proxy vira um homem no meio consentido.

## Firewalls e filtragem

Firewall decide o que passa, e a primeira divisão é de memória: o stateless olha cada pacote isolado contra uma lista (barato, burro, precisa de regra pra ida e pra volta); o stateful lembra das conexões e libera sozinho as respostas do que foi iniciado de dentro ("deixa sair, e deixa voltar o que é resposta"). Quem guarda essa memória no Linux é o conntrack, a tabela de conexões rastreadas, a mesma que o NAT usa, e ela é finita: tabela cheia é conexão nova sendo descartada com sintomas misteriosos.

A política que separa firewall de enfeite é default deny: nega tudo, libera o necessário, de preferência com a última regra registrando o que foi negado. A lista de exceções documenta a rede melhor que a wiki.

No Linux, o motor é o netfilter, no kernel, com ganchos por onde todo pacote passa. O `iptables` foi a interface clássica por vinte anos; o `nftables` é o sucessor, com sintaxe unificada. As cadeias dizem o papel da máquina: INPUT filtra o que chega pra ela, OUTPUT o que sai dela, FORWARD o que a atravessa (a cadeia que importa quando o Linux é roteador, e a que o Docker enche de regras sem pedir licença).

Na nuvem, o conceito virou serviço: security groups são um firewall stateful distribuído, aplicado na interface de cada instância, seguindo a instância pra onde ela for. A mesma disciplina de default deny vale, com o pecado capital da nuvem sendo a regra "liberado de qualquer origem" esquecida num grupo.

## Balanceamento de carga e proxies

Balanceador existe pra uma caixa virar várias sem o cliente saber. A divisão fundamental é a altura do corte: o balanceador L4 trabalha com IP e porta, repassa bytes sem entender o conteúdo, é rápido e opaco; o L7 fala HTTP, lê path, host e headers, roteia "o /api pro serviço tal", termina TLS, faz retry e reescreve o que precisar. Pagando com mais processamento e mais conhecimento sobre o tráfego.

Na mesma família moram os proxies, e a direção define o nome: o proxy reverso fica na frente dos servidores representando eles (o cliente nem sabe quantos backends existem); o forward proxy fica na frente dos clientes representando eles (a saída controlada da rede corporativa).

O arroz com feijão da distribuição: algoritmos (round robin distribuindo na vez, least connections mandando pra quem está mais folgado, hash do cliente pra consistência), health checks tirando da roda quem não responde (e a sutileza de que um health check raso demais mantém na roda um backend que responde ping e erra tudo), e sticky sessions prendendo o cliente ao mesmo backend quando a aplicação guarda estado local, o que é sempre uma dívida sendo rolada.

E a alta disponibilidade do próprio balanceador: o VIP, um IP virtual que flutua entre duas máquinas via VRRP (o keepalived, na prática), com o backup assumindo o IP e anunciando via ARP gratuito quando o titular morre. Em escala de internet, o truque final é o anycast: o mesmo IP anunciado via BGP de vários lugares do mundo, com o roteamento levando cada cliente ao mais próximo. É balanceamento feito pela própria internet, e é assim que o 8.8.8.8 e os CDNs estão "perto" de todo mundo ao mesmo tempo. Por baixo dessa frase simples moram as perguntas que separam o anycast de livro do anycast de produção: o que acontece quando um dos lugares continua anunciando o IP sem conseguir atender ? E quando um balanceador só não aguenta e é preciso pôr vários atrás do mesmo IP ? As respostas (anúncio condicionado à saúde, hash consistente, DSR) estão em redes avançadas.

## VPNs e túneis

Túnel é a ideia mais reciclada das redes: pacote dentro de pacote, o malote lacrado viajando pela transportadora pública. Uma VPN é um túnel com criptografia: o pacote inteiro vira carga cifrada de outro pacote, e as duas pontas fingem estar na mesma rede.

O IPsec é o padrão histórico, poderoso e burocrático, vivendo nos túneis entre empresas e equipamentos de borda. O OpenVPN dominou uma era rodando TLS em espaço de usuário, flexível e verboso. E o WireGuard é o ZFS das VPNs: repensado do zero, pouquíssimo código, criptografia moderna sem menu de opções (menos escolha, menos erro), configuração que cabe numa tela, e desempenho que envergonha os anteriores. Virou módulo do kernel Linux e padrão de fato pra coisa nova.

Os formatos de uso são dois: site a site (duas redes inteiras costuradas por um túnel entre os roteadores, transparente pros usuários) e acesso remoto (a máquina do funcionário entra na rede da empresa de onde estiver). E nem todo túnel cifra: o GRE encapsula sem segredo nenhum (útil pra levar tráfego por caminhos que não o entenderiam), e o VXLAN encapsula frames L2 inteiros dentro de UDP, criando redes de camada 2 por cima de redes de camada 3, o tecido das nuvens e dos datacenters modernos. Toda essa seção, lembre, paga o imposto do MTU. (E as WANs corporativas entre datacenters raramente são túneis pela internet: normalmente são VPNs de operadora sobre MPLS, outro mundo que a segunda metade abre.)

## Rede no Linux por dentro

No Linux, a rede é visível e manipulável peça por peça, e a família `ip` substituiu o folclore do ifconfig: `ip addr` mostra interfaces e endereços, `ip route` mostra a tabela de rotas (e `ip route get` responde "por onde sairia um pacote pra este destino ?", pergunta de ouro). O policy routing vai além da tabela única: regras (`ip rule`) escolhem entre várias tabelas de rota conforme a origem ou a marca do pacote, o mecanismo por trás de "tráfego do cliente A sai pelo link A".

As peças de montar são o que faz containers existirem: a bridge é um switch virtual dentro do kernel; o par veth é um cabo virtual com duas pontas; e o network namespace é uma pilha de rede inteira e isolada (interfaces, rotas, firewall próprios). A receita de container: cria um namespace, espeta uma ponta do veth dentro e a outra na bridge do host, e pronto, o processo isolado tem rede. Não é metáfora, é literalmente o que o Docker faz.

O bonding agrega interfaces físicas (o lado Linux do LACP da camada 2), e alguns sysctls aparecem em todo servidor de verdade: `ip_forward` liga o encaminhamento entre interfaces (sem ele, o Linux se recusa a ser roteador), `somaxconn` dimensiona a fila de conexões aceitáveis de um socket que escuta, e a faixa de portas efêmeras define quantas conexões de saída simultâneas existem pra um mesmo destino, limite que máquinas fazendo NAT ou proxy pesado conhecem bem.

## Containers, Kubernetes e nuvem

A rede do Docker é a receita do namespace com três temperos: no modo bridge (padrão), cada container vive atrás da bridge com IP privado, saindo pro mundo via NAT e publicando portas via DNAT (o `-p 8080:80` é uma regra de iptables); no modo host, o container usa a pilha do host diretamente, sem isolamento de rede; e redes nomeadas do Docker dão DNS interno entre containers.

O Kubernetes impõe um contrato mais ambicioso: todo pod tem seu IP e todo pod fala com todo pod, sem NAT no meio, em qualquer nó. Quem cumpre o contrato é o plugin CNI escolhido, e as duas estratégias clássicas são o overlay (VXLAN costurando os nós, simples e universal) e o roteamento nativo (cada nó anuncia os IPs dos seus pods na rede real, inclusive via BGP, como o Calico faz). Em cima dos pods, que nascem e morrem, os Services dão endereço estável: ClusterIP (um VIP interno), NodePort (uma porta alta em cada nó), LoadBalancer (um balanceador de verdade provisionado na nuvem). Quem traduz o VIP do Service nos IPs dos pods vivos é o kube-proxy, reescrevendo pacotes via iptables ou IPVS, com as stacks modernas fazendo isso em eBPF (Cilium) e dispensando o kube-proxy. O Ingress (e sua sucessão, a Gateway API) é o L7 da história: um proxy reverso dentro do cluster roteando por host e path pros Services. Tudo isso descreve um cluster; o que acontece quando são dois, em datacenters diferentes, e um deles cai, é um dos capítulos de redes avançadas.

Na nuvem, o vocabulário muda e os conceitos não: a VPC é a sua rede privada virtual; subnets públicas têm rota pro internet gateway, privadas não; route tables são as tabelas de rotas de sempre; o NAT gateway é o masquerade como serviço (a subnet privada sai pra internet, mas não recebe); e peering costura VPCs, com a regra de sempre de que faixas de IP sobrepostas não se costuram. Debugar rede na nuvem é descobrir em qual dessas camadas (security group, ACL de subnet, route table) a intenção morreu.

## O caminho de um pacote, ou: o que acontece quando você digita uma URL

O par do "caminho de uma escrita" do texto de armazenamento. Você digita a URL e aperta Enter; eis a jornada, com o que pode quebrar em cada porta e qual ferramenta enxerga cada uma:

1. Resolução de nome: o navegador consulta seus caches, o sistema consulta o hosts e o resolver (stub local, depois recursivo), e a árvore do DNS responde. Quebra aqui: registro errado, TTL antigo em cache, resolver fora. Enxerga: `dig`, `dig +trace`.
2. Decisão de rota: destino na minha subrede ou não ? Consulta a tabela, elege gateway ou entrega direta. Quebra: máscara errada, rota ausente, gateway errado via DHCP. Enxerga: `ip route get`.
3. ARP: preciso do MAC do próximo salto (o gateway, provavelmente). Cache ou broadcast. Quebra: ARP spoofing, vizinho sumido. Enxerga: `ip neigh`.
4. O frame sai: a placa monta o frame, o switch consulta a tabela MAC e encaminha, o STP garante que há caminho sem loop, a VLAN certa importa. Quebra: duplex mismatch, porta errada, VLAN errada. Enxerga: `ethtool`, contadores de erro.
5. NAT na borda: o roteador de casa (e talvez o CGNAT do provedor) reescreve origem e anota na tabela de tradução. Quebra: tabela cheia, timeout de conexão ociosa. Enxerga: `conntrack -L`.
6. A travessia: o pacote salta de AS em AS pela internet, cada roteador fazendo longest prefix match, o TTL descontando a cada salto, o BGP tendo decidido o caminho. Quebra: vazamento de rota, link congestionado, perda. Enxerga: `mtr`, que mostra perda e latência por salto.
7. Handshake TCP (ou QUIC): SYN, SYN+ACK, ACK com o servidor (ou o balanceador na frente dele). Quebra: porta fechada (RST na cara, connection refused), firewall descartando em silêncio (timeout). Enxerga: `nc`, `curl -v`, `ss`.
8. Handshake TLS: negociação, SNI anunciando o host, certificado validado na cadeia. Quebra: certificado expirado, cadeia incompleta, relógio da máquina errado, SNI errado. Enxerga: `curl -v`, `openssl s_client`.
9. A requisição chega: o balanceador L7 termina TLS, escolhe um backend saudável pelo health check, repassa; o backend processa (e provavelmente dispara as próprias chamadas de rede pra bancos e serviços, repetindo esta lista inteira em miniatura). Quebra: backend doente na roda, sticky session pro backend errado, timeout interno. Enxerga: logs do balanceador, métricas.
10. A resposta volta: refazendo o caminho, com o NAT desfazendo a tradução pela tabela, o TCP confirmando bytes, o navegador renderizando. Quebra: MTU no caminho de volta (o blackhole clássico), rota assimétrica confundindo firewall stateful. Enxerga: `tcpdump` nas duas pontas, comparando o que saiu com o que chegou.

Dez etapas, dez lugares pra morrer, e o diagnóstico profissional é descobrir o velório certo em vez de reiniciar o roteador com fé.

## Kit de diagnóstico do dia a dia

As ferramentas que resolvem 95% dos mistérios, na ordem em que costumam entrar em cena:

`ip a`, `ip r` e `ip neigh` respondem o básico existencial: tenho endereço ? tenho rota ? enxergo meu gateway ? `ss -tulpn` mostra quem escuta em qual porta (o sucessor do netstat), e `ss -ti` vai além: estatísticas por socket, incluindo RTT medido e retransmissões, uma mina de ouro esquecida.

`ping` prova alcance e mede RTT; `mtr` é o traceroute adulto, mostrando perda e latência por salto continuamente (com a ressalva de que roteador despriorizando ICMP gera "perda" no meio do caminho que não afeta o destino; perda real aparece do salto em diante até o fim).

`dig` interroga o DNS (e `dig +trace` percorre a árvore desde a raiz, denunciando em qual delegação a resposta diverge). `curl -v` mostra a conversa inteira (resolução, conexão, TLS, headers), e `curl -w` com formato de tempos separa quanto custou o DNS, o connect, o TLS e o primeiro byte, transformando "o site está lento" em um culpado específico.

`nc` testa se uma porta abre, sem aplicação envolvida. `iperf3` mede o throughput real entre duas máquinas, separando "a rede entrega" de "a aplicação consome". `ethtool` revela velocidade, duplex e erros físicos da placa. `nft list ruleset` mostra o firewall de fato carregado (não o que a wiki diz), e `conntrack -L` abre a tabela de conexões rastreadas.

E quando a dúvida sobrevive a tudo isso, `tcpdump` captura a verdade nua (com o Wireshark pra dissecar com calma): o pacote saiu ? chegou ? voltou ? Capturar nas duas pontas e comparar encerra discussões que dashboards alimentam por dias.

Junto com as ferramentas, o método, que vale mais que elas: diagnostique de baixo pra cima. Link está up ? Tenho IP ? Tenho rota ? O nome resolve ? A porta abre ? O TLS fecha ? A aplicação responde ? Cada degrau descarta metade do universo, e é o contrário de chutar "deve ser o DNS" (mesmo que, admito, às vezes seja).

## Amarrando tudo: um mapa mental

A visão de cima, porque redes também são uma pilha e cada camada responde uma pergunta diferente:

1. Meio físico (cobre, fibra, rádio): o sinal existe e com que qualidade.
2. Enlace (Ethernet, switch, VLAN, WiFi): entrega local por MAC, domínios de broadcast sob controle, sem loops.
3. Rede (IP, roteamento, NAT, ICMP): entrega global por endereço, salto a salto, cada roteador decidindo o próximo.
4. Transporte (TCP, UDP, QUIC): entrega de processo a processo, com a confiabilidade que a aplicação pedir.
5. Serviços de infraestrutura (DHCP, DNS): quem me dá endereço e quem traduz nomes, os dois alicerces invisíveis.
6. Aplicação (HTTP, TLS e tudo acima): a conversa que interessa, cifrada e multiplexada.
7. E transversais a tudo: segurança (firewall, segmentação, criptografia), observabilidade (as ferramentas do kit) e resiliência (o que cada camada faz quando um pedaço dela falha), que atravessam todas as camadas. As duas primeiras estão espalhadas pelo texto; a terceira é a segunda metade inteira.

No armazenamento, a pergunta que organiza tudo era "qual o padrão de acesso". Em redes, a pergunta é: **onde o pacote morreu ?** Toda investigação é descer essa pilha com método até encontrar o velório, e todo design decente é construir a pilha de modo que, quando o pacote morrer, ele morra avisando.

## Vinte perguntas pra se testar

1. **Ping funciona, mas o site não abre. O que pode ser ?** Ping só prova camada 3 e ICMP. Dali pra cima tudo ainda pode falhar: teste o DNS (`dig`), a porta (`nc` ou `curl`), o firewall de aplicação e o TLS. Alcançar a máquina e conversar com o serviço são coisas diferentes.

2. **SSH conecta, mas trava ao listar um diretório grande. Por quê ?** Cheiro forte de MTU e PMTUD quebrado por ICMP bloqueado: os pacotes pequenos do handshake e do prompt passam, e os grandes da listagem somem sem aviso. Reveja a seção de MTU.

3. **Por que uma única conexão TCP não usa todo o link de longa distância ?** Por causa do BDP e da janela: com RTT alto, a janela limita quantos bytes ficam no ar, e o throughput tem teto matemático. Perda de pacotes e o algoritmo de congestionamento pesam junto. Daí as transferências paralelas.

4. **Qual a diferença entre switch e roteador ?** O switch encaminha frames por MAC dentro de um domínio de camada 2. O roteador encaminha pacotes por IP entre redes diferentes. Um olha o malote, o outro olha o envelope.

5. **Por que um loop de cabo derruba a rede inteira ?** Frames de camada 2 não têm TTL: broadcasts circulam pra sempre e se multiplicam a cada volta até saturar tudo. É a broadcast storm, e é exatamente o que o STP existe pra prevenir.

6. **Mudei o registro DNS e metade dos usuários ainda vê o IP antigo. Por quê ?** Caches pelo mundo respeitando o TTL que valia quando consultaram. Não é propagação, é expiração. Baixe o TTL antes da migração, não depois.

7. **O que é TIME_WAIT e por que tenho milhares ?** É o estado de quem fechou a conexão primeiro, mantido por duas vezes o tempo máximo de vida de um segmento, de guarda contra pacotes atrasados contaminarem conexões novas na mesma tupla. Milhares deles costumam denunciar falta de keep alive ou de pooling, não um vazamento.

8. **Connection refused x connection timed out: o que cada um diz ?** Refused: o host está lá e respondeu com RST, não há nada escutando naquela porta. Timeout: ninguém respondeu nada, o que cheira a firewall descartando em silêncio, rota errada ou host fora do ar. O refused é um não educado; o timeout é o silêncio no telefone.

9. **Como um pacote decide entre o gateway e a entrega direta ?** Comparando o destino com as subredes das interfaces (via máscara) e consultando a tabela de rotas pela rota mais específica, o longest prefix match. `ip route get` mostra a decisão pronta.

10. **Por que não consigo abrir porta no roteador de casa ?** CGNAT: o IP "público" do seu roteador é um 100.64.x.x compartilhado, e o IP público de verdade mora no provedor. Port forwarding na sua caixa não adianta, porque a porta precisaria abrir na caixa do provedor.

11. **TCP ou UDP pra voz e jogos ? Por quê ?** UDP. Um pacote atrasado é inútil (o momento da fala ou do quadro já passou) e retransmitir só aumenta o jitter. Melhor perder um pacote e seguir do que congelar tudo esperando.

12. **O que muda no IPv6 em relação a NAT e firewall ?** Sem NAT como regra, os hosts voltam a ser endereçáveis diretamente, então o firewall precisa existir de fato e estar certo. Esquecer as regras do v6 enquanto se capricha no v4 é das falhas mais comuns da transição.

13. **Pra que serve o SNI ?** Pro cliente declarar, já no início do handshake TLS, qual host ele quer. É o que permite um mesmo IP servir dezenas de sites com certificados diferentes, e é também um dos últimos pedaços em claro que um observador do tráfego enxerga.

14. **Balanceador L4 x L7: quando usar cada um ?** L4 é rápido e opaco: enxerga IP e porta, repassa bytes, serve pra qualquer protocolo. L7 entende HTTP: roteia por path e header, termina TLS, faz retry e métrica rica. Use L4 pra desempenho bruto e protocolos arbitrários; L7 quando precisa de inteligência de aplicação.

15. **VLAN é segurança ?** É segmentação. A segurança vem do firewall ou das ACLs entre as VLANs, e do cuidado com a VLAN nativa e com VLAN hopping. Separar os cômodos não adianta se as portas entre eles não têm fechadura.

16. **Como um container ganha rede ?** Com um network namespace próprio (pilha de rede isolada), um par veth fazendo de cabo virtual entre o namespace e uma bridge no host, e NAT com DNAT pra sair pro mundo e publicar portas. É a seção de Linux por dentro, montada em três comandos.

17. **Por que 1% de perda de pacotes é tão grave ?** Porque o TCP lê cada perda como congestionamento e corta a janela, que demora rodadas inteiras pra crescer de novo. O throughput não cai 1%, despenca de forma desproporcional. Perda pequena e constante é veneno de conexão longa.

18. **O que é bufferbloat ?** Buffers grandes demais nos equipamentos do caminho, que sob carga trocam perda por fila: a latência explode enquanto a banda "sobra". A rede parece lenta com o link folgado, e o teste é simples: pingue algo durante um upload pesado e veja o RTT multiplicar.

19. **Quando usar anycast ?** Pra serviços sem estado ou quase, como DNS e CDN: o mesmo IP anunciado via BGP de vários pontos do mundo, com o roteamento levando cada cliente ao ponto mais próximo. Balanceamento e proximidade feitos pela própria internet, sem balanceador no meio.

20. **Por que "it's always DNS" ?** Porque quase tudo começa com uma resolução de nome, porque o cache esconde o problema por um tempo (tudo funciona até o TTL expirar, aí quebra "do nada") e porque o erro raramente se apresenta como erro de DNS: vira timeout, vira serviço fora, vira lentidão. A culpa chega disfarçada, e o `dig` desmascara.

## Redes avançadas

Tudo até aqui é o chão que todo mundo pisa, e tem uma característica que passa despercebida: quase sempre descreve um caminho só. Um gateway padrão, um link de saída, um provedor, um balanceador, um datacenter. Funciona, e cada um desses "um" é um ponto onde a rede inteira pode morrer. Redes robustas são o que acontece quando se elimina cada ponto único, e a surpresa é que duplicar nunca é só duplicar: dois caminhos exigem decidir qual usar, perceber rápido quando um morre, não misturar o que deve ficar separado e não transformar a redundância numa nova forma de falhar junto.

Esta seção é esse andar de cima, e tem uma pergunta só: o que um engenheiro de redes especialista precisa saber pra montar redes resilientes, redes que continuam entregando quando um cabo, um equipamento, um datacenter ou uma pessoa falha ? É o conhecimento de quem desenha os fabrics dos datacenters, os backbones das operadoras e as redes das nuvens grandes.

Só que aqui as siglas se multiplicam, e uma lista de definições não ensina nada: BFD, ECMP, RD e RT só fazem sentido quando você sente a dor que cada um resolve. Então a seção começa pelos princípios (que valem pra qualquer rede, de qualquer tamanho) e depois vira uma história, em que cada termo aparece no momento em que o problema dele aparece.

### Antes da tecnologia: como pensar resiliência

Antes de qualquer protocolo, o especialista carrega meia dúzia de ideias que decidem se a rede sobrevive. Os protocolos dos capítulos seguintes são só jeitos de colocar essas ideias em prática.

**Tudo falha; a pergunta é o que falha junto.** Cabos são cortados, fontes queimam, software trava, pessoas digitam errado. Resiliência não é evitar falhas, é garantir que cada falha tenha um tamanho pequeno e conhecido. Esse tamanho tem nome: **domínio de falha** (o conjunto de coisas que caem juntas quando um componente cai) e **raio de explosão** (blast radius, quanto do serviço é afetado). Um switch de rack é um domínio de falha de um rack; uma camada 2 esticada pelo prédio é um domínio de falha do prédio. Boa parte do desenho de redes é encolher domínios de falha.

**Redundância só vale se as cópias não compartilham destino.** Dois links entre os mesmos dois prédios parecem redundantes até alguém descobrir que as duas fibras passam pelo mesmo duto, e uma retroescavadeira corta as duas de uma vez. O nome técnico é **SRLG** (Shared Risk Link Group): links que compartilham um risco escondido, como o mesmo duto, o mesmo prédio, o mesmo quadro de energia ou o mesmo fornecedor por baixo de dois "fornecedores". O mesmo vale pra software: dois roteadores redundantes com a mesma versão de sistema compartilham o mesmo bug, e um anúncio malformado pode derrubar os dois no mesmo segundo. Redundância de verdade exige diversidade física (rotas de fibra diferentes, alimentação A e B em cada equipamento, salas diferentes) e, nos pontos críticos, às vezes diversidade de versão ou de fabricante.

**Redundância precisa caber na falha.** Dois links de 10 Gbps, cada um rodando a 70%, não são redundantes: quando um cai, o outro precisaria carregar 14 Gbps. A regra de capacidade é planejar pro estado degradado: com N caminhos, os N menos 1 que sobram precisam aguentar a carga (N+1), e pra componentes críticos, N+2, porque a segunda falha costuma acontecer durante o conserto da primeira. Na prática, isso significa que links redundantes em par rodam abaixo de 50% em operação normal, e isso não é desperdício, é o preço do seguro.

**Falhar rápido e limpo é melhor que falhar devagar e pela metade.** Um equipamento que desliga é fácil: os vizinhos percebem e desviam. O pesadelo é a **falha cinzenta**, o componente que parece vivo e não funciona (interface up, encaminhamento morto; perda de 2% dos pacotes; latência que oscila). Uma rede resiliente detecta rápido, tira da rota o que está doente e prefere um componente fora do ar a um componente meio no ar.

**A rede depende de coisas que não são a rede.** DNS, NTP (relógio errado quebra certificados e correlação de logs), o servidor de autenticação dos equipamentos (TACACS ou RADIUS), o sistema de automação, a própria rede de gerência. Se o único caminho pra acessar os roteadores passa pela rede que caiu, você está trancado do lado de fora da casa em chamas. Mapear essas dependências, e garantir que a recuperação não dependa do que quebrou, é parte do desenho.

**Simplicidade é uma propriedade de confiabilidade.** Cada mecanismo novo é mais uma coisa que pode falhar, interagir mal com outra ou confundir quem está de plantão às três da manhã. O especialista não é quem conhece mais recursos, é quem escolhe o menor conjunto que resolve o problema e sabe exatamente como cada um se comporta na falha.

**O que não é medido não é resiliente.** Redundância nunca testada é esperança. A única forma de saber que o failover funciona é provocar a falha, de propósito e com observação, e medir quanto tempo e quantos pacotes custou.

Guarde essas sete ideias. Daqui pra frente, cada capítulo é uma delas virando tecnologia.

### A história

A personagem é uma empresa fictícia de comércio eletrônico, a Loja. Ela começa com alguns racks num datacenter, cresce pra dezenas, abre um segundo datacenter em outra cidade, coloca tudo em Kubernetes, precisa sobreviver à queda de um site inteiro e, um dia, decide treinar modelos de IA. Em cada etapa, alguma coisa quebra ou não escala, e a resposta é um pedaço da rede avançada.

### Capítulo 1: de três racks pra cinquenta (spine-leaf)

No começo, a rede da Loja é a de qualquer empresa média: switches de acesso nos racks, ligados a um par de switches de agregação, ligados a um core. Uma árvore. E tudo é uma camada 2 grande, com a mesma VLAN atravessando o prédio, porque é cômodo: qualquer servidor fala com qualquer outro sem roteador no meio.

O primeiro problema aparece no orçamento. Cada switch de rack tem dois cabos subindo pra agregação, por redundância. Mas camada 2 com dois caminhos é loop, e o STP (que vimos lá atrás) resolve bloqueando um dos dois. Ou seja: a Loja paga dois uplinks em cada rack e usa um. Metade da banda de subida está parada por decreto.

O segundo problema aparece no tráfego. A árvore foi desenhada pra um mundo norte-sul: o cliente entra pela internet, fala com um servidor, a resposta sai. Mas a Loja quebrou o monólito em microsserviços, e agora um único clique em "finalizar compra" vira umas vinte chamadas internas: catálogo, estoque, preço, cupom, frete, pagamento, antifraude, banco de dados, cache, fila. Esse é o tráfego leste-oeste, servidor falando com servidor, e ele passou a ser a maior parte do volume. Numa árvore, servidores de racks diferentes conversam subindo até a agregação ou o core e descendo de novo, e esses andares de cima viram o gargalo.

O terceiro problema aparece num sábado à noite: alguém espeta um cabo errado, o STP demora a reagir ou é mal configurado, e uma broadcast storm derruba o prédio inteiro, porque o domínio de camada 2 é o prédio inteiro.

A resposta da indústria foi resgatar uma ideia de 1953, da telefonia, chamada rede Clos, que no datacenter ganhou o apelido de **spine-leaf**. A regra é simples: os servidores ligam nos **leafs** (o switch do topo de cada rack), cada leaf liga em **todos** os **spines**, e só. Leaf não liga em leaf, spine não liga em spine.

```mermaid
flowchart TB
  s1["Spine 1"]
  s2["Spine 2"]
  l1["Leaf 1"]
  l2["Leaf 2"]
  l3["Leaf 3"]
  l4["Leaf 4"]
  l1 --- s1
  l1 --- s2
  l2 --- s1
  l2 --- s2
  l3 --- s1
  l3 --- s2
  l4 --- s1
  l4 --- s2
  l1 --- r1["Servidores do rack 1"]
  l2 --- r2["Servidores do rack 2"]
  l3 --- r3["Servidores do rack 3"]
  l4 --- r4["Servidores do rack 4"]
```

Veja o que isso compra. O serviço de catálogo no rack 1 chama o estoque no rack 4: o pacote sobe do leaf 1 pra um spine qualquer e desce pro leaf 4. Sempre três saltos, não importa quais racks, e sempre com dois caminhos de custo igual (via spine 1 ou via spine 2), ambos em uso ao mesmo tempo. Nenhum cabo fica parado.

E o crescimento fica previsível, como peças de Lego. A Loja precisa de mais racks ? Adiciona leafs, cada um ligado a todos os spines. O tráfego entre racks está apertado ? Adiciona um terceiro spine, e todo leaf ganha mais um caminho.

A conta que todo projeto de spine-leaf faz é a **oversubscription**, a razão entre a banda que entra num leaf pelos servidores e a banda que sai dele pros spines. Digamos que cada leaf da Loja tenha 48 servidores a 25 Gbps (1200 Gbps "pra baixo") e 8 uplinks de 100 Gbps (800 Gbps "pra cima"): razão de 1,5:1. Na prática, isso significa que, se todos os servidores do rack transmitirem ao mesmo tempo pra fora do rack, só cabem dois terços. Pra uma loja virtual, onde nem todo mundo fala ao mesmo tempo, 3:1 é comum e aceitável. Guarde esse número, porque no último capítulo a Loja vai treinar IA, e aí a conversa muda.

Por fim, a decisão que resolve o sábado à noite: no spine-leaf moderno, **a camada 3 desce até o leaf**. Cada cabo entre leaf e spine é um link roteado ponto a ponto (o /30 ou /31 da seção de IP), cada rack tem sua própria subrede, e o STP sai de cena. Um loop ou uma tempestade de broadcast agora fica presa dentro de um rack, porque broadcast não atravessa roteador. O preço: dois servidores em racks diferentes não estão mais na mesma rede de camada 2. Quase sempre isso é ótimo. Quando não é, existe o capítulo 7.

### Capítulo 2: alguém precisa contar onde mora cada rede (BGP no datacenter)

Com cinquenta racks, a Loja tem cinquenta subredes, uma por leaf, e cem links roteados entre leafs e spines. Cada leaf precisa saber como chegar às outras 49 subredes. Escrever isso com rotas estáticas daria 50 × 49 rotas, e cada rack novo exigiria mexer em todos os outros. Precisa de um protocolo de roteamento dinâmico: cada roteador conta aos vizinhos o que conhece, e todo mundo aprende sozinho.

A escolha óbvia seria o OSPF, o protocolo "de dentro de casa" que vimos na seção de roteamento. No OSPF, todo roteador mantém uma cópia do mapa completo da rede e, quando algo muda, a notícia é inundada pra todos, que recalculam tudo. Funciona muito bem até certo tamanho, mas num fabric grande, uma interface oscilando num canto faz a rede inteira recalcular.

Os grandes datacenters escolheram, em vez disso, o mesmo **BGP** da internet, rodando **eBGP** em cada link (o desenho está documentado na RFC 7938). No BGP, cada roteador não conhece o mapa, só o que os vizinhos contaram: "a rede 10.1.4.0/24 está atrás de mim". Na prática, a conversa é assim: o leaf 4 diz aos dois spines "a 10.1.4.0/24 mora aqui"; cada spine repete isso aos outros leafs; o leaf 1 fica sabendo que chega à 10.1.4.0/24 pelo spine 1 ou pelo spine 2. É um protocolo de fofoca organizada, e por isso escala: cada sessão é só um par de vizinhos, e uma falha mexe só nas rotas afetadas.

Aqui aparece o primeiro conceito que precisa de contexto: o **AS_PATH**. Cada rota BGP carrega a lista dos sistemas autônomos (AS) por onde passou, e um roteador **recusa qualquer rota que já contenha o próprio número de AS**. É assim que o BGP evita loops: se a rota voltou pra mim, ela deu a volta. Por isso o desenho dos números de AS dentro do datacenter não é burocracia. O padrão é dar um número próprio pra cada leaf e um único número compartilhado por todos os spines. Uma rota anunciada pelo leaf 4 (AS 65004) chega ao leaf 1 com o caminho `65000 65004` (spine, depois leaf 4). E o fato de os spines compartilharem o 65000 tem um efeito colateral desejado: se um spine tentar aprender uma rota que passou por outro spine e por um leaf (spine, leaf, spine), o 65000 já está no caminho e ela é recusada. O fabric nunca usa um leaf como atalho entre spines, que é exatamente o que se quer. Os números usados são das faixas privadas, 64512 a 65534 (16 bits) ou 4200000000 a 4294967294 (32 bits), que não aparecem na internet, do mesmo jeito que o 10.0.0.0/8 não aparece.

O "e" de eBGP também tem contexto. **eBGP** é a sessão entre ASes diferentes, e é o que roda em todo link do fabric, já que cada leaf é seu próprio AS. **iBGP** é a sessão entre roteadores do **mesmo** AS, típica de operadoras, onde centenas de roteadores formam um AS só. Dentro do mesmo AS, o AS_PATH não muda (todo mundo tem o mesmo número), então a proteção contra loop vira outra regra: uma rota aprendida de um vizinho iBGP não é repassada a outro vizinho iBGP. A consequência prática é que, numa operadora, todo roteador precisaria ter sessão com todos os outros. Com 100 roteadores, isso dá 100 × 99 / 2 = 4950 sessões. A saída é o **route reflector**: alguns roteadores recebem permissão pra quebrar a regra e repassar as rotas, e os demais só precisam de sessão com eles.

Outro termo que nasce de uma dor concreta é o **BGP unnumbered**. Cem links roteados significam cem subredes /31 pra planejar, documentar e configurar, e cada sessão BGP precisa do IP do vizinho escrito na configuração. O unnumbered aproveita que toda interface com IPv6 ganha sozinha um endereço link local: a sessão sobe sobre ele, e as rotas IPv4 são anunciadas com next hop IPv6 (RFC 8950). A configuração, no FRR, deixa de citar IPs:

```
router bgp 65001
 neighbor swp51 interface remote-as external
 neighbor swp52 interface remote-as external
```

Leia como: "fale BGP com quem estiver do outro lado destas duas portas, seja qual for o AS". Cabear um rack novo vira plugar e subir.

E o último detalhe deste capítulo é o que leva ao próximo. Uma sessão BGP percebe que o vizinho morreu de dois jeitos: o link cai (rápido) ou os keepalives param de chegar. Os valores padrão em muitas implementações são keepalive a cada 60 segundos e **hold time** de 180: o vizinho só é declarado morto depois de três minutos de silêncio.

### Capítulo 3: o spine que morreu sem avisar (BFD e convergência)

Numa madrugada, o spine 1 da Loja trava. Não desliga: o sistema operacional congela, mas as portas continuam com luz e link up. Os leafs não percebem nada de errado, porque nenhuma interface caiu. Continuam mandando metade do tráfego pro spine 1, que não encaminha mais nada. Só depois de três minutos sem keepalive o BGP desiste do vizinho. Três minutos com metade das requisições entre racks caindo num buraco.

Esse tipo de falha tem nome: **falha cinzenta**. O componente parece vivo pra quem olha de fora e está morto pra quem depende dele. Falha que derruba o link qualquer equipamento percebe em milissegundos; a cinzenta só aparece pra quem testa o caminho continuamente.

O **BFD** (Bidirectional Forwarding Detection, RFC 5880) é exatamente esse teste contínuo. Dois vizinhos trocam pacotes minúsculos em intervalos de milissegundos, e se um número combinado deles seguidos não chega, o BFD declara o caminho morto e avisa o protocolo de roteamento, que derruba a sessão na hora. Ele não substitui o BGP; ele é o alarme de incêndio que o BGP não tem. A configuração típica num leaf diz isso literalmente:

```
interface Ethernet0/0
 bfd interval 300 min_rx 300 multiplier 3
!
router bgp 65001
 neighbor SPINES fall-over bfd
```

Leia como: "mande um pacote BFD a cada 300 ms, espere receber a cada 300 ms, e com 3 perdidos seguidos, dê o vizinho por morto; e quando o BFD disser que morreu, derrube a sessão BGP com os spines". O tempo de detecção é intervalo vezes multiplicador: 300 × 3 = 900 ms. De três minutos pra menos de um segundo.

Só que detectar é o primeiro de quatro passos da **convergência**, o processo de a rede voltar a encaminhar tudo corretamente depois de uma mudança:

1. **Detectar**: alguém percebe a falha (o BFD, nesse caso).
2. **Propagar**: o leaf avisa os vizinhos que perdeu o caminho, e a notícia se espalha.
3. **Recalcular**: cada roteador escolhe um novo melhor caminho.
4. **Programar**: o novo caminho é gravado na tabela que o hardware consulta pra encaminhar (a FIB, que aparece no capítulo 5).

Com milhares de rotas, os passos 3 e 4 podem custar mais que a detecção. Por isso as técnicas avançadas fazem como um GPS que já calculou a rota alternativa antes do engarrafamento: o **LFA** (Loop Free Alternate) e sua versão mais completa, o **TI-LFA**, guardam um próximo salto reserva pronto; o **BGP PIC** organiza a tabela de modo que milhares de prefixos apontem pra um mesmo objeto de next hop, e trocar esse objeto troca todos de uma vez.

E aqui entra uma disciplina que separa engenharia de torcida: **medir**. A equipe da Loja deixa um `ping -i 0.2` rodando entre dois racks, derruba o spine 1 de propósito e olha o buraco entre a última resposta antes da falha e a primeira depois. Sem BFD, o buraco é de minutos; com BFD, de menos de um segundo. Esse número não é o tempo exato de convergência do protocolo e muito menos a disponibilidade anual do serviço, mas é um dado medido, e dado vale mais que a promessa do datasheet.

Um último aprendizado desse incidente: depois que o spine 1 morreu, a loja continuou vendendo normalmente, só com um spine. Isso é sucesso ? Em parte. A **redundância** acabou: se o spine 2 cair antes de alguém consertar o 1, a Loja para. Disponibilidade é o serviço estar no ar; redundância é a capacidade de sobreviver à próxima falha. Perder um caminho redundante precisa disparar alerta mesmo que nenhum cliente tenha percebido, porque é a margem de segurança que foi gasta.

### Capítulo 4: dois spines, dois caminhos, um hash (ECMP)

Quando o spine 1 volta, o leaf 1 da Loja passa a ter de novo dois caminhos de custo igual pra cada rack. A tabela de rotas mostra os dois:

```
leaf1# show ip route 10.1.4.0/24
  10.1.4.0/24 via 10.0.11.1, Ethernet0/0   (spine 1)
              via 10.0.21.1, Ethernet0/1   (spine 2)
```

Isso é **ECMP** (Equal Cost Multipath): com vários caminhos igualmente bons, o roteador instala todos e divide o tráfego. A pergunta é: divide como ?

A resposta ingênua seria alternar pacote a pacote, um por cada spine. Só que os dois caminhos nunca têm exatamente a mesma latência, e os pacotes de uma mesma conexão TCP chegariam fora de ordem. O TCP interpreta pacote fora de ordem como sinal de perda, retransmite e corta a janela. O throughput desaba. Por isso o ECMP divide **por fluxo**: o roteador calcula um hash da tupla de cinco elementos (protocolo, IPs e portas) e usa o resultado pra escolher o caminho. Todo pacote da mesma conexão gera o mesmo hash e segue o mesmo caminho; conexões diferentes se espalham.

Essa escolha tem consequências que aparecem em produção:

- **Fluxos elefantes.** Às 22h, o backup do banco da Loja abre uma única conexão de 40 Gbps. O hash a coloca no spine 1. Por azar, outras conexões grandes também caem lá. O spine 1 fica saturado enquanto o spine 2 está tranquilo, e a média de uso, que parece ótima no dashboard, esconde o problema. Por isso ferramentas de transferência pesada abrem várias conexões paralelas: cada uma tem seu próprio hash e se espalha.
- **Polarização.** Se cada andar da rede usa a mesma função de hash com a mesma semente, a decisão de um andar se repete no seguinte. Os fluxos que foram "pra esquerda" no leaf também vão "pra esquerda" no andar de cima, e metade dos links do andar de cima fica sem tráfego. A correção é variar a semente por equipamento.
- **Rearranjo na falha.** Com um hash simples do tipo "resto da divisão pelo número de caminhos", quando um caminho sai do grupo, a conta muda pra todo mundo e quase todos os fluxos trocam de caminho, até os que estavam no spine saudável. O **resilient hashing** muda só os fluxos que estavam no caminho que morreu. Pra roteamento puro, isso é conforto; pra balanceadores (capítulo 10), é a diferença entre conexões sobreviverem ou não.

No BGP, ECMP precisa ser pedido explicitamente (`maximum-paths 2`), e tem uma pegadinha. Por padrão, o BGP só considera dois caminhos equivalentes se os AS_PATHs forem **idênticos**, número por número. Num fabric com um AS por leaf, um roteador de borda pode receber a mesma rota por dois caminhos como `65000 65012 65004` e `65000 65013 65004`: mesmo tamanho, ASNs diferentes no meio. Ele escolhe um e ignora o outro. A opção `bgp bestpath as-path multipath-relax` diz: "mesmo tamanho basta".

### Capítulo 5: escolhendo caminhos de propósito (política de BGP)

A Loja contrata dois provedores de internet: o provedor A, barato, e o provedor B, mais caro, que deve servir só de reserva. A rede agora não deve escolher o caminho "mais curto", e sim o que a empresa quer. É aqui que o BGP mostra sua natureza: ele é menos um protocolo de menor caminho e mais uma **linguagem de política**.

Quando um roteador BGP recebe vários caminhos pra mesma rede, ele aplica uma sequência de critérios, parando no primeiro que desempata. Simplificada, no estilo da Cisco: weight (local ao roteador), **local preference** (maior ganha, vale pra todo o AS), rota originada localmente, **AS_PATH** mais curto, origem, **MED** (menor ganha), eBGP antes de iBGP, menor custo interno até o next hop e, por último, desempates como o router ID. Não precisa decorar a lista; o que importa é perceber que os primeiros critérios são escolhas suas, e o AS_PATH (o "menor caminho") só entra se você não tiver dito nada antes.

O tráfego que **sai** da Loja é fácil de controlar, porque a decisão é tomada nos roteadores dela. Basta dar local preference maior às rotas recebidas do provedor A:

```
route-map DO-PROVEDOR-A permit 10
 set local-preference 200
```

Todo roteador da Loja passa a preferir sair pelo A, e o B só é usado se as rotas do A sumirem.

O tráfego que **entra** é outra história, porque a decisão é tomada nos roteadores do resto da internet, que a Loja não controla. Ela só pode **influenciar**. A técnica clássica é o **AS path prepending**: anunciar os prefixos pelo provedor B com o próprio AS repetido algumas vezes (`set as-path prepend 64500 64500 64500`), de modo que o caminho via B pareça mais longo e o resto do mundo prefira o A. É um pedido, não uma ordem: uma rede lá fora com local preference configurado pra preferir o B vai ignorar o prepend. Esse é um dos fatos mais importantes de quem opera BGP: você manda no que sai e negocia o que entra.

Pra escrever política, três ferramentas aparecem em toda configuração:

- A **prefix-list** responde "quais redes ?". Por exemplo: do provedor de trânsito, aceite tudo menos as faixas privadas; pro provedor, anuncie só o 203.0.113.0/24 da Loja e nada mais. Sem esse filtro, um erro interno pode anunciar pro mundo uma rede que não é sua.
- O **route-map** é o `if/then` do roteador: se a rota casar com a prefix-list tal, aplique tal atributo, senão passe pra próxima regra.
- As **communities** são etiquetas de 32 bits no formato `AS:valor` que viajam penduradas na rota. A Loja combina internamente que `65100:300` significa "isto é um VIP de serviço" e `65100:400` significa "isto é rede de produção". O leaf que origina a rota põe a etiqueta; o roteador de borda, lá na frente, decide pela etiqueta ("anuncie pra WAN tudo que for 65100:300") sem precisar de uma lista de prefixos que alguém esquece de atualizar. Existem communities com significado padrão, como a `no-export` ("não repasse pra fora do seu AS"), e as large communities (RFC 8092), pra quem tem ASN de 32 bits.

E aqui está o conceito que salva horas de diagnóstico. Um dia, a equipe da Loja anuncia uma rota nova, confirma que ela aparece no BGP e o tráfego simplesmente não vai pra lá. O motivo é que existem três tabelas, não uma:

1. A **tabela do BGP** guarda tudo o que o BGP aprendeu e marca o melhor caminho dele (`show ip bgp`).
2. A **RIB**, a tabela de rotas propriamente dita (`show ip route`), escolhe entre protocolos diferentes quando dois deles conhecem o mesmo destino. O critério é a **distância administrativa**, uma medida de confiança na fonte: nos valores da Cisco, rede conectada 0, rota estática 1, eBGP 20, OSPF 110, iBGP 200 (menor ganha). No caso da Loja, alguém tinha deixado uma rota estática antiga pro mesmo prefixo; com distância 1, ela vence o eBGP (20) e a rota nova nunca entra na RIB.
3. A **FIB**, a cópia otimizada da RIB que o hardware consulta pacote a pacote (na Cisco, o CEF; `show ip cef`). É ela que de fato encaminha. Se a memória do ASIC estiver cheia, por exemplo, a rota pode estar na RIB e não estar na FIB.

Diagnóstico avançado de roteamento é olhar as três, nessa ordem.

### Capítulo 6: o segundo datacenter (MPLS e L3VPN)

A Loja abre um segundo datacenter em outra cidade, pra sobreviver à perda de um site inteiro. Os dois precisam trocar tráfego privado: replicação de banco, chamadas entre serviços, administração. As opções são três. Uma VPN pela internet (barata, mas com latência variável e o imposto de MTU dos túneis). Uma fibra própria entre as cidades (excelente e muito cara). Ou contratar uma WAN privada de uma operadora, que é o que a Loja faz.

Pra entender o que a Loja comprou, vale olhar pelo lado da operadora. Ela tem mil clientes corporativos, e boa parte deles usa 10.0.0.0/8 internamente. Ela precisa levar o tráfego de todos pelo mesmo backbone sem misturar ninguém, e sem que os roteadores do núcleo precisem conhecer as rotas internas de mil empresas. Os dois termos centrais, MPLS e L3VPN, são as respostas pra esses dois problemas.

**Primeiro problema: o núcleo não deve conhecer as redes dos clientes.** A solução é o **MPLS**, que encaminha por **rótulo** em vez de endereço. Ele insere um cabeçalho pequeno (32 bits, com um rótulo de 20 bits) entre o frame Ethernet e o pacote IP, por isso o apelido de "camada 2,5". A analogia é a etiqueta de bagagem no aeroporto: ninguém nas esteiras abre a mala nem lê o endereço da sua casa; cada esteira olha a etiqueta e manda a mala adiante. Os roteadores da operadora têm papéis com nomes que aparecem em todo contrato e diagrama:

- **CE** (Customer Edge): o roteador do cliente, aqui o roteador de borda de cada datacenter da Loja.
- **PE** (Provider Edge): o roteador da operadora onde o cliente se conecta. É ele que conhece as redes do cliente, coloca o rótulo na entrada e tira na saída.
- **P** (Provider): os roteadores do núcleo. Só conhecem o caminho entre PEs e só olham rótulos. Não sabem que a Loja existe.

Quem combina os rótulos de transporte entre os roteadores da operadora é normalmente o **LDP**: cada roteador associa um rótulo a cada destino interno (os endereços de loopback dos PEs, aprendidos via OSPF ou IS-IS) e conta aos vizinhos. Na tabela de encaminhamento MPLS de um P, aparece com frequência a ação "Pop Label", que confunde quem vê pela primeira vez. É o **penultimate hop popping**: o PE de destino pede (anunciando um rótulo especial, o implicit null, de valor 3) que o roteador anterior a ele retire o rótulo de transporte, porque ali ele não tem mais utilidade, e o PE não precisa gastar duas consultas.

**Segundo problema: mil clientes com as mesmas faixas de IP.** A solução é a **L3VPN** (RFC 4364), montada em três peças:

- A **VRF** é uma tabela de rotas separada dentro do mesmo roteador, uma por cliente. É a VLAN da camada 3: no PE1, a VRF da Loja e a VRF de um banco podem ambas ter 10.0.0.0/8, e nunca se encontram. (O Linux tem o mesmo recurso, e VRF sem MPLS, só pra separar tabelas dentro de um equipamento, se chama VRF lite.)
- O **RD** (Route Distinguisher) resolve a mistura no transporte. Quando o PE1 conta ao PE2 sobre as redes de seus clientes, o 10.0.0.0/8 da Loja e o do banco viajariam como o mesmo prefixo. O RD é um prefixo de 8 bytes colado na rota que a torna única: `65400:1:10.0.0.0/8` e `65400:7:10.0.0.0/8` são rotas diferentes. O RD só distingue; ele não decide nada.
- O **RT** (Route Target) decide pra onde cada rota vai. É uma etiqueta (uma community estendida) colocada na rota ao sair de uma VRF; cada VRF tem uma lista de RTs que aceita importar. A VRF da Loja no PE1 exporta com `65400:100` e a VRF da Loja no PE2 importa `65400:100`: as redes dos dois datacenters se encontram, e as do banco nunca chegam lá. Com RTs assimétricos, dá pra montar topologias específicas: um banco pode fazer as agências importarem só as rotas da matriz e a matriz importar as de todas, e as agências não conversam entre si (hub and spoke).

Quem carrega essas rotas entre os PEs é o **MP-BGP** (o BGP estendido pra transportar outros tipos de endereço), numa sessão iBGP entre as loopbacks dos PEs. Junto com cada rota vai o rótulo VPN, que diz ao PE de destino em qual VRF entregar. O pacote viaja então com dois rótulos empilhados:

```mermaid
flowchart LR
  ce1["CE (DC1 da Loja)"] -->|"IP"| pe1["PE1: consulta a VRF da Loja e empilha dois rótulos"]
  pe1 -->|"rótulo de transporte + rótulo VPN + IP"| p["P: só troca o rótulo de transporte"]
  p -->|"PHP: só rótulo VPN + IP"| pe2["PE2: o rótulo VPN escolhe a VRF da Loja"]
  pe2 -->|"IP"| ce2["CE (DC2 da Loja)"]
```

O rótulo de fora diz "leve até o PE2"; o de dentro diz "e lá, entregue na VPN da Loja". Note que, do ponto de vista da Loja, não há MPLS nenhum: o CE manda e recebe IP comum. O MPLS é problema da operadora.

Entre o CE e o PE, a Loja roda eBGP, e o capítulo 5 volta a importar: com prefix-lists na saída, ela anuncia pra WAN só as redes que o outro datacenter precisa enxergar (servidores, pods, VIPs) e não a rede de gerência, por exemplo. Com communities, marca quais rotas são VIPs.

E um detalhe de RD que parece burocracia e muda o failover. Se os dois datacenters anunciam o mesmo prefixo (vai acontecer no capítulo 9) e os dois PEs usam o mesmo RD, as duas rotas viram, pro BGP, o mesmo prefixo. Um route reflector no meio escolhe a melhor e só repassa essa, escondendo a outra. Quando a melhor some, o PE remoto precisa esperar a alternativa ser anunciada. Com RDs diferentes por PE, as duas são rotas distintas, as duas chegam a todo mundo, e o caminho reserva já está na tabela quando o principal morre.

(Pra completar o mapa: existe também a L2VPN, com pseudowires ou VPLS, em que a operadora estica um segmento Ethernet entre sites. A Loja não usou, porque esticar camada 2 entre cidades leva os problemas de broadcast e loop do capítulo 1 pra escala de duas cidades.)

Por fim, vale saber pra onde esse núcleo está evoluindo, porque é o que você vai encontrar nas operadoras nos próximos anos. O roteamento normal sempre escolhe o caminho mais curto, e às vezes a operadora quer outro: mandar o tráfego de vídeo por uma rota mais longa e ociosa, ou garantir que dois circuitos de um mesmo cliente nunca passem pelo mesmo trecho (o SRLG dos princípios). A ferramenta clássica pra isso, o RSVP-TE, cria túneis reservados e obriga cada roteador do caminho a guardar o estado de cada túnel, o que pesa com milhares deles. O **Segment Routing** inverte a lógica: o roteador de entrada escreve no próprio pacote a lista de pontos por onde ele deve passar ("vá até o roteador de Campinas, depois pegue o link pra Curitiba"), e o núcleo só obedece, sem guardar nada por túnel. Os identificadores desses pontos são distribuídos pelo próprio IGP (IS-IS ou OSPF), então o LDP também sai de cena. Existe em duas versões: SR-MPLS, onde os pontos são rótulos MPLS comuns, e SRv6, onde são endereços IPv6. E traz de brinde o **TI-LFA** do capítulo 3: como o caminho é só uma lista, cada roteador pré-calcula um desvio pra falha de qualquer link ou vizinho e troca em dezenas de milissegundos.

### Capítulo 7: quando alguém insiste em camada 2 (VXLAN e EVPN)

De volta ao fabric. Um sistema legado da Loja, um ERP antigo, exige que seus servidores estejam todos na mesma subrede, e a equipe de virtualização quer migrar VMs entre racks sem trocar o IP delas. Mas o fabric do capítulo 1 tem uma subrede por rack, sem camada 2 entre racks.

A solução é recriar a camada 2 **em cima** do fabric roteado, com um túnel: o **VXLAN**. O leaf de origem pega o frame Ethernet inteiro, coloca dentro de um pacote UDP (porta 4789) e o envia pelo fabric roteado até o leaf de destino, que desembrulha e entrega o frame como se os dois servidores estivessem no mesmo switch. O fabric de baixo (o **underlay**) só vê pacotes UDP entre leafs e continua roteado, com ECMP e tudo. A rede virtual de cima (o **overlay**) é a camada 2 que o ERP queria. O equipamento que embrulha e desembrulha se chama **VTEP**, normalmente o próprio leaf.

Dois números explicam por que o VXLAN pegou. Cada rede virtual tem um identificador de 24 bits, o VNI, o que dá 16 milhões de redes, contra os 4094 de VLAN, um limite real pra nuvens com milhares de clientes. E o envelope custa uns 50 bytes, o que traz de volta a seção de MTU: se o underlay tem MTU 1500, o frame original não cabe. Por isso fabrics com VXLAN rodam o underlay com jumbo frames, 9000 ou próximo disso.

Só que o VXLAN puro tem um problema: ele aprende como um switch, inundando. Quando a VM do ERP manda um ARP perguntando quem é o 10.50.0.20, o leaf não sabe onde ele está e precisa copiar o broadcast pra todos os outros leafs que participam daquela rede virtual. Com dezenas de leafs e milhares de VMs, o fabric passa a carregar uma enxurrada de broadcasts encapsulados.

A resposta é o **EVPN** (RFC 7432, e RFC 8365 pra VXLAN): usar o MP-BGP, o mesmo da L3VPN, como plano de controle do overlay. Em vez de descobrir as coisas inundando, cada leaf **anuncia** o que tem: "o MAC tal, com o IP 10.50.0.20, está atrás de mim". Isso traz três ganhos concretos:

- **Supressão de ARP.** Quando a VM pergunta quem é 10.50.0.20, o leaf local já sabe a resposta pelo BGP e responde ele mesmo. O broadcast nem sai do rack.
- **Anycast gateway.** O gateway padrão das VMs (digamos 10.50.0.1) existe em todos os leafs, com o mesmo IP e o mesmo MAC. Quando uma VM migra do rack 1 pro rack 7, o gateway continua sendo "o switch logo ali", e o tráfego dela não precisa voltar ao rack 1 pra sair.
- **Multihoming de servidores.** Um servidor ligado com um cabo em cada um de dois leafs (pra sobreviver à perda de um leaf) aparece pro resto do fabric como um único segmento Ethernet (identificado por um ESI), e os dois leafs se coordenam via BGP. Isso substitui o MLAG, as soluções proprietárias de "dois switches fingindo ser um".

Moral do capítulo: o padrão moderno não é "camada 2 ou camada 3", é underlay roteado pra tudo e overlay EVPN só onde a camada 2 é realmente necessária.

### Capítulo 8: Kubernetes conversando com o fabric

A Loja migra seus serviços pra Kubernetes, um cluster por datacenter. Lá atrás vimos que o contrato do Kubernetes é "todo pod fala com todo pod sem NAT" e que existem duas estratégias: overlay (túnel entre os nós, normalmente VXLAN) ou roteamento nativo. Com o fabric BGP pronto, o roteamento nativo é a escolha natural.

Na prática, cada nó do cluster recebe um bloco de IPs pros seus pods (digamos um /24) e o CNI, aqui o Cilium, abre uma sessão BGP com o leaf do rack e anuncia: "a 10.64.3.0/24 está atrás de mim". Os pods passam a ser destinos de primeira classe no fabric. Um servidor fora do Kubernetes, ou um pod no outro datacenter, chega a um pod pelo roteamento comum, sem túnel e sem o custo de MTU do encapsulamento. Pros Services do tipo LoadBalancer, o Cilium também anuncia o IP do Service (o VIP) via BGP.

Isso só funciona com planejamento de endereços, o **IPAM**, feito com antecedência. Os blocos de pods do DC1 e do DC2 não podem se sobrepor, senão o fabric e a WAN não saberiam pra qual lado mandar um 10.64.3.5. A Loja reserva 10.64.0.0/12 pro DC1 e 10.80.0.0/12 pro DC2, e dentro de cada um separa faixas por ambiente (produção, staging). É a mesma regra do peering de VPCs na nuvem: redes que se sobrepõem não se costuram.

O roteamento nativo também muda o que acontece com o masquerade. Num cluster com overlay, o tráfego do pod pra fora costuma sair com SNAT pro IP do nó. Com os pods roteáveis, a Loja desliga o masquerade pras faixas internas, e um serviço do outro lado vê o IP real do pod que o chamou, o que facilita logs, auditoria e políticas de segurança.

### Capítulo 9: o mesmo endereço nos dois datacenters (anycast condicionado à saúde)

A Loja quer que a entrada dos clientes sobreviva à queda de um datacenter sem depender de DNS (que, como vimos, depende de caches expirarem). A ferramenta é o **anycast**, que apareceu na seção de balanceamento: o mesmo IP anunciado via BGP de vários lugares, com o roteamento levando cada cliente ao ponto mais próximo.

Os dois datacenters passam a anunciar o VIP 192.168.210.10/32. Em operação normal, o roteador da WAN enxerga duas rotas pro mesmo endereço e escolhe a mais próxima de cada cliente. Até aqui é a definição de livro. O que a definição de livro não conta está na palavra **anunciar**.

Um anúncio BGP é uma promessa: "mande pra cá que eu atendo". Imagine que a aplicação do DC1 caia, mas o roteador do DC1 continue anunciando o VIP. O roteamento continua mandando clientes pro DC1, e eles caem num buraco negro, com o DC2 saudável e ocioso do outro lado. O anycast sozinho não sabe nada sobre a aplicação; ele só sabe o que foi anunciado.

Por isso o anycast sério **amarra o anúncio à saúde do serviço**. Fora do Kubernetes, a forma clássica é um daemon que faz health check na aplicação e fala BGP (o ExaBGP é o exemplo mais conhecido): enquanto a aplicação responde, ele anuncia o VIP; quando para, retira o anúncio. No Kubernetes com Cilium, o mesmo efeito vem do `externalTrafficPolicy: Local`: um nó só anuncia o VIP se tem, nele mesmo, pods prontos daquele serviço. A equipe da Loja testa assim:

```
kubectl --context dc1 -n prod scale deploy/vitrine --replicas=0
```

Antes do teste, os dois nós de cada datacenter que rodam a vitrine anunciam o VIP. Depois, o DC1 não anuncia nada, o DC2 continua com seus dois anúncios, e a WAN passa a ter uma única rota pro VIP, apontando pro DC2. Ninguém mexeu em sessão BGP, route-map ou VRF: uma mudança na aplicação mudou o roteamento. Note também a granularidade: o anúncio é por nó. Perder um worker retira um anúncio, não o datacenter inteiro.

Três cuidados aparecem cedo ou tarde:

- **Conexões têm estado.** Se a rota muda no meio de uma conexão TCP, os pacotes seguintes chegam a um datacenter que nunca ouviu falar dela e recebem um RST. O cliente precisa reconectar. Anycast funciona bem pra requisições curtas e serviços quase sem estado (DNS, CDN, APIs) justamente porque mudanças de rota são raras e cada conexão dura pouco.
- **Flapping.** Uma aplicação que oscila entre saudável e doente faz o anúncio aparecer e sumir, e cada volta custa convergência pra rede inteira. A proteção é histerese: exigir vários health checks bons seguidos antes de voltar a anunciar.
- **Acoplamento de falhas.** A equipe pensou em deixar o DC1 continuar anunciando e encaminhar pro DC2 quando os pods locais acabassem. Parece mais resiliente, mas cria um risco: se o DC1 perder a aplicação **e** a WAN ao mesmo tempo, ele continua anunciando o VIP sem ter pra onde mandar o tráfego. A Loja preferiu separar os mecanismos: anycast cuida da entrada (o tráfego norte-sul, cliente chegando) e o mesh entre clusters (capítulo 11) cuida do tráfego interno (leste-oeste, serviço chamando serviço). Cada mecanismo falha de um jeito, e um não arrasta o outro.

Esse VIP é privado, anunciado dentro da WAN da Loja. Na internet pública a lógica é a mesma, com um prefixo público (pelo menos um /24, como veremos no capítulo 12) anunciado de vários lugares.

### Capítulo 10: um balanceador não basta (ECMP, Maglev e DSR)

A Black Friday chega, e um único balanceador L4 da Loja vira o gargalo: ele não passa de um certo volume de pacotes por segundo e, sozinho, é um ponto único de falha. A solução é ter vários balanceadores, e aí os capítulos anteriores se juntam: os quatro balanceadores anunciam o mesmo VIP via BGP (anycast dentro do datacenter), e o roteador na frente deles divide os fluxos por ECMP (capítulo 4). Cada balanceador escolhe um backend e encaminha.

O problema aparece quando o balanceador 3 reinicia. O ECMP passa a dividir entre três, e muitos fluxos que estavam nos balanceadores 1, 2 e 4 mudam de balanceador também (o rearranjo do capítulo 4). Uma conexão TCP que estava no balanceador 1, indo pro backend X, agora chega ao balanceador 2. Se o balanceador 2 escolher o backend Y, o Y recebe pacotes de uma conexão que não conhece e responde com RST. Cliente desconectado no meio da compra.

A solução é que **todos os balanceadores escolham o mesmo backend pra mesma conexão**, sem precisar conversar entre si. Isso é **hash consistente**: o backend é escolhido por um hash da tupla, calculado do mesmo jeito em todos os balanceadores. O **Maglev**, publicado pelo Google em 2016, é o algoritmo mais citado: ele monta uma tabela de consulta grande (com um número primo de posições, como 65537) em que cada backend ocupa uma fatia, de forma que, quando um backend entra ou sai, só uma pequena parte das entradas muda de dono. Na prática combina-se esse hash com uma tabela local de conexões conhecidas, pra cobrir os casos de borda.

O segundo problema da Black Friday é de banda. Uma requisição pra ver um produto tem algumas centenas de bytes; a resposta, com imagens e páginas, pode ter centenas de kilobytes. Se tudo volta pelo balanceador, ele carrega a parte grande do tráfego à toa. O **DSR** (Direct Server Return) corta esse caminho: o balanceador só encaminha a ida, e o backend responde **direto pro cliente**, usando o VIP como endereço de origem.

```
ida:   cliente -> VIP -> balanceador -> backend
volta: backend (origem = VIP) -> cliente
```

Pro cliente, a resposta veio do VIP, como esperado. Pra isso funcionar, o backend precisa aceitar pacotes destinados ao VIP e responder com ele. Na versão clássica de camada 2, o VIP é configurado na interface de loopback de cada backend, com o ARP suprimido (pelos sysctls `arp_ignore` e `arp_announce`), pra que só o balanceador responda "o VIP sou eu" na rede. Nas versões modernas, o balanceador encapsula o pacote (IPIP, Geneve ou, no Cilium, opções no cabeçalho IP) e o backend desembrulha.

O DSR tem custo: o balanceador nunca vê a resposta. Então ele não pode terminar TLS, não pode fazer roteamento L7 nem medir o tempo de resposta. E um firewall stateful no caminho vê só a ida ou só a volta de cada conexão (o problema de rota assimétrica da seção do caminho de um pacote) e pode descartar o que não reconhece. DSR é ferramenta de L4 pra volume, não substituto de um proxy L7.

Do mesmo tema vem uma pergunta que a equipe de segurança da Loja faz logo: "por que os logs da aplicação mostram o IP do nó, e não o do cliente ?". No Kubernetes, isso depende do `externalTrafficPolicy`:

- Com `Cluster` (o padrão), qualquer nó pode receber o tráfego do VIP e repassá-lo pra um pod em outro nó. Pra que a resposta volte pelo mesmo caminho, o nó faz SNAT, e o pod vê o IP do nó. A distribuição é boa, mas o IP do cliente se perde e há um salto a mais.
- Com `Local`, o nó só entrega pra pods dele mesmo, sem SNAT, e o pod vê o IP real do cliente. Em troca, a distribuição fica desigual (um nó com um pod recebe tanto quanto um nó com três) e o anúncio precisa seguir os endpoints, que é exatamente o comportamento do capítulo 9.

O DSR, por não reescrever a origem, também preserva o IP do cliente. Em L7, onde o proxy abre uma nova conexão, o IP original viaja num header (X-Forwarded-For) ou no PROXY protocol.

### Capítulo 11: serviço chamando serviço entre datacenters (multi-cluster)

O checkout da Loja chama o serviço de pagamento. Os dois rodam nos dois clusters. Se o pagamento do DC1 cair, o checkout do DC1 deveria usar o pagamento do DC2, sem que ninguém mude configuração. Isso é failover leste-oeste, e há três abordagens:

- **DNS global (GSLB)**: o nome `pagamento.loja.interno` resolve pro endereço do site saudável. Simples, mas herda tudo o que vimos sobre TTL e cache: o failover leva o tempo de os caches expirarem, e aplicações que guardam o IP resolvido nunca percebem.
- **Anycast**: o do capítulo 9. Bom pra entrada, mais grosso pra serviço interno.
- **Mesh entre clusters**: Cilium ClusterMesh, Istio multi-cluster, Submariner. Os clusters compartilham informações sobre serviços e endpoints, e cada cluster sabe chamar os pods do outro.

A Loja usa o ClusterMesh. O primeiro ponto é perceber o que ele **não** é: ele não é um proxy por onde as requisições passam. Cada cluster roda um componente (o clustermesh-apiserver, com um etcd próprio) que publica o estado local: nós, identidades de segurança, endpoints e serviços. Os agentes do outro cluster leem esse estado e programam o próprio plano de dados. Na hora da requisição, o pacote vai direto do pod do checkout pro pod do pagamento, roteado pelo fabric e pela WAN. O mesh sincroniza estado; ele não carrega tráfego.

Os pré-requisitos são os dos capítulos anteriores: faixas de pods que não se sobrepõem (capítulo 8), alcance roteado entre os clusters (capítulo 6) e confiança mútua. Os componentes de sincronização se autenticam com **mTLS**, o certificado dos dois lados que vimos na seção de TLS, então um cluster só aceita estado de quem apresentar um certificado assinado por uma autoridade em que ele confia. E as identidades compartilhadas permitem que uma política de rede no DC1 ("só o checkout pode chamar o pagamento") reconheça um checkout do DC2.

Com o mesh no lugar, a Loja marca o serviço de pagamento como **global** nos dois clusters e liga a **afinidade local**: o checkout prefere os pods de pagamento do próprio datacenter e só usa os remotos quando não houver nenhum local saudável. O motivo é concreto: cada chamada pela WAN soma alguns milissegundos e consome uma banda que custa caro, e numa compra com vinte chamadas internas isso se acumula. Com o teste de sempre (zerar as réplicas do pagamento no DC1 e deixar um loop chamando o serviço a cada segundo), a equipe vê algo assim:

```
19:05:30 dc1
19:05:31 ERRO: connection refused
19:05:32 dc2
19:05:33 dc2
```

Uns dois segundos e uma conexão recusada até as respostas passarem a vir do DC2, sem mudança de DNS nem de BGP: o endereço do serviço é o mesmo, quem mudou foi a escolha do backend no plano de dados. Dois cuidados de interpretação: esse número tem resolução de um segundo e mede a falha de um serviço, não a perda do datacenter inteiro; e afinidade local não é balanceamento por carga, então um único pod local saudável recebe toda a demanda local, mesmo que esteja sobrecarregado.

### Capítulo 12: a borda da internet (multihoming, peering e trânsito)

Voltando aos dois provedores do capítulo 5: ter dois links de internet não é, por si só, **multihoming** de verdade. Se a Loja usa endereços emprestados por cada provedor (endereços **PA**, provider aggregatable), cada link tem seus próprios IPs, e quando o provedor A cai, os serviços publicados com IPs do A somem com ele. O failover passa a depender de DNS.

Multihoming de verdade exige que a Loja tenha seu próprio número de AS e seus próprios prefixos (**PI**, provider independent), obtidos no registro regional (no Brasil, via Registro.br/NIC.br), e anuncie esses prefixos pelos dois provedores. Aí a internet aprende dois caminhos pros mesmos endereços, e a queda de um provedor vira só uma rota a menos. Há um tamanho mínimo: na prática, a internet filtra anúncios IPv4 menores que /24 e IPv6 menores que /48, pra conter o tamanho da tabela global, que já passa de um milhão de rotas IPv4.

Com AS próprio, a Loja entra também na economia da internet, que tem duas relações:

- **Trânsito**: a Loja paga um provedor pra levá-la à internet inteira. É o que os provedores A e B vendem.
- **Peering**: duas redes trocam tráfego diretamente, só entre os próprios clientes, normalmente sem cobrança. A Loja descobre que boa parte dos seus clientes usa duas grandes operadoras de banda larga. Em vez de pagar trânsito pra entregar esse tráfego, ela faz peering com essas operadoras. O lugar onde isso acontece em escala são os pontos de troca de tráfego (IX), e o Brasil tem um dos maiores ecossistemas do mundo, o IX.br, com dezenas de localidades.

E existe uma consequência curiosa da economia: o **hot potato**. Cada rede, pra economizar o próprio backbone, entrega o tráfego ao vizinho no ponto de interconexão mais próximo da origem. A ida e a volta de uma mesma conexão seguem caminhos diferentes, porque cada lado empurra a batata quente pro outro o mais cedo possível. Rotas assimétricas na internet não são defeito: são o normal.

### Capítulo 13: quando alguém anuncia o que é seu (segurança de roteamento)

Numa manhã, o tráfego dos clientes da Loja some. Investigando, a equipe descobre que uma rede do outro lado do mundo está anunciando o prefixo da Loja. Parte da internet passou a mandar os clientes pra lá. Pode ser erro de digitação ou ataque; pro BGP tanto faz, porque ele acredita no que ouve. Se o anúncio falso for **mais específico** (um /24 dentro de um /22 da Loja), é pior ainda: pelo longest prefix match, ele vence em toda a internet. Foi exatamente o mecanismo do incidente do YouTube em 2008.

A defesa estrutural é o **RPKI**. O dono de um prefixo publica, no sistema do registro regional, um certificado chamado **ROA** que diz: "o prefixo 192.0.2.0/24, até o tamanho /24, só pode ser originado pelo AS 64500". Roteadores que fazem **ROV** (Route Origin Validation) consultam esses ROAs e descartam anúncios inválidos: o mesmo /24 vindo do AS errado, ou um /25 que excede o tamanho autorizado. O RPKI tem um limite importante: ele valida quem **origina** a rota, não o caminho até ela. Um vazamento em que a origem é legítima, mas a rota passou por quem não deveria (um cliente repassando rotas de um provedor pro outro, por exemplo), passa pelo ROV. Pra isso existem propostas de validação de caminho, como o **ASPA**, ainda em adoção (o BGPsec, mais antigo, quase não foi implantado).

Além da criptografia, a segurança de roteamento é higiene de configuração, e cada item responde a um acidente real:

- **Filtros de prefixo por vizinho**: um provedor que aceita de um cliente só os prefixos que ele de fato possui teria barrado a maior parte dos sequestros da história.
- **max-prefix**: se um vizinho que normalmente anuncia 10 rotas de repente anunciar 900 mil (alguém vazou a tabela inteira da internet), a sessão é derrubada antes de o estrago se espalhar.
- **Filtragem de bogons**: descartar faixas que nunca deveriam aparecer na internet, como as privadas.
- **GTSM**: os pacotes de uma sessão BGP entre vizinhos diretos são exigidos com TTL 255. Um atacante a vários saltos de distância não consegue forjar pacotes que cheguem com esse TTL.
- **Autenticação da sessão** com TCP-AO (ou o antigo MD5), pra que ninguém injete pacotes na sessão TCP do BGP.

O MANRS é a iniciativa que reúne essas práticas num compromisso público entre operadoras, e um bom checklist pra quem começa a operar um AS.

### Capítulo 14: quando o kernel vira gargalo (eBPF, XDP, DPDK e SmartNICs)

O cluster da Loja cresceu pra milhares de Services, e os nós que ainda usavam o kube-proxy com iptables começaram a gastar CPU visível só encaminhando pacotes. O motivo é estrutural: o iptables organiza as regras em listas percorridas em sequência, e o kube-proxy gera regras proporcionais ao número de Services e endpoints. Mais Services, listas maiores, mais trabalho por pacote e atualizações mais lentas.

O **eBPF** permite carregar pequenos programas, verificados pra não travar nem corromper nada, em pontos de gancho do kernel. O Cilium usa isso pra trocar as listas do iptables por consultas em tabelas hash (os mapas eBPF): achar o backend de um Service custa o mesmo com dez ou dez mil Services. Foi essa troca que permitiu à Loja dispensar o kube-proxy.

Na Black Friday seguinte chega um ataque DDoS de milhões de pacotes por segundo. Descartar esses pacotes com regras de firewall comuns ainda custa caro, porque o kernel já gastou trabalho montando a estrutura de cada pacote antes de a regra rodar. O **XDP** é um gancho eBPF no driver da placa, antes de o kernel fazer qualquer coisa: o programa olha os bytes crus e decide descartar, passar ou reenviar. Descarte em XDP custa uma fração do normal, e balanceadores L4 de grande escala rodam inteiramente ali.

Existem ainda dois caminhos mais radicais. O **DPDK** tira o kernel do caminho: a aplicação fala direto com a placa, em espaço de usuário, consultando a placa em laço contínuo (polling) em vez de esperar interrupções. É o que firewalls virtuais, roteadores de software e funções de rede de operadoras móveis usam, ao preço de dedicar núcleos de CPU girando 100% do tempo, com ou sem tráfego. E as **SmartNICs** e **DPUs** levam o trabalho pra própria placa de rede, que tem processadores próprios: encapsulamento, criptografia, firewall e, nas nuvens, o plano de dados inteiro da virtualização de rede (o modelo do Nitro, na AWS). A nuvem não quer gastar com a rede virtual os núcleos que vende ao cliente. Nos switches, a mesma ideia aparece em linguagens como o P4, que tornam programável o pipeline do próprio ASIC.

### Capítulo 15: a Loja decide treinar IA (RDMA e Ethernet sem perda)

A Loja compra um cluster de GPUs pra treinar um modelo de recomendação. E descobre que a rede, que nunca foi o gargalo das lojas virtuais, virou o gargalo do treinamento.

O motivo é a forma do trabalho. Em treinamento distribuído, cada GPU calcula sobre sua parte dos dados e, a cada passo, todas trocam resultados entre si numa **operação coletiva** (a mais famosa é o all-reduce) antes de seguir. O passo só termina quando a última troca termina. Se um único fluxo entre duas GPUs atrasar, as outras centenas ficam esperando. Por isso, nesse mundo, a média de latência importa pouco: manda a **latência de cauda**, o pior caso. E lembra da oversubscription do capítulo 1 ? Aqui todos os servidores transmitem ao mesmo tempo por definição, então o fabric de GPUs é desenhado sem oversubscription, 1:1.

A tecnologia central é o **RDMA** (Remote Direct Memory Access): uma máquina lê ou escreve direto na memória da outra, sem passar pela CPU nem pelo kernel do destino. Tira cópias e interrupções do caminho e derruba a latência. O RDMA nasceu no **InfiniBand**, uma rede própria, sem perda por construção. Pra rodar em Ethernet, existe o **RoCEv2** (RDMA sobre UDP, porta 4791).

Aqui aparece o choque cultural. Ethernet perde pacotes por natureza (buffer cheio, descarta), e o TCP foi feito pra conviver com isso. Muitas implementações de RoCE, não: quando um pacote se perde, retransmitem uma janela inteira a partir dele, e o desempenho despenca. A Ethernet precisou aprender a não perder, com dois mecanismos que trabalham juntos:

- **PFC** (Priority Flow Control, 802.1Qbb): quando o buffer de um switch está quase cheio, ele manda o vizinho **pausar** aquela classe de tráfego por um instante. É o semáforo na entrada da via expressa. Funciona, mas tem um lado sombrio: pausas se propagam pra trás, de switch em switch, e podem formar tempestades de pausa ou até deadlocks que congelam partes da rede.
- **ECN** com controle de congestionamento (o **DCQCN** é o mais usado com RoCE): em vez de esperar a fila encher, o switch marca os pacotes quando a fila começa a crescer, e o emissor desacelera antes de a pausa ser necessária. É frear ao ver as luzes de freio lá na frente, não ao bater.

Os clusters de IA também mudaram a topologia: nos desenhos **rail optimized**, a GPU número 1 de cada servidor fica num plano de rede, a número 2 noutro, e assim por diante, porque as operações coletivas tendem a juntar GPUs de mesma posição. E a indústria está redesenhando o transporte pra tolerar perda sem depender de PFC, que é a proposta do Ultra Ethernet Consortium.

### Capítulo 16: quando nem todo pacote é igual (QoS)

Às 22h, o backup do capítulo 4 começa a atravessar a WAN entre os datacenters e satura o link. Na mesma hora, o atendimento da Loja está em chamadas de voz com clientes, também pela WAN, e as chamadas começam a picotar. A voz não precisa de muita banda; ela precisa que seus pacotes não fiquem presos numa fila atrás de quilômetros de backup.

Isso é QoS, e o primeiro ponto é perceber quando ele importa: **só sob congestionamento**. Com o link folgado não há fila, e não há o que priorizar. Quando há fila, o QoS decide quem passa primeiro, em três etapas:

1. **Classificar e marcar**: identificar o tráfego e gravar a classe no campo **DSCP** do cabeçalho IP (6 bits). A voz da Loja recebe EF (Expedited Forwarding, valor 46), o padrão pra tempo real; o backup recebe uma classe de baixa prioridade.
2. **Enfileirar por classe**: nos pontos de gargalo (a saída pra WAN), cada classe tem sua fila, e a de voz é atendida primeiro, com um limite pra não monopolizar o link.
3. **Tratar o excesso**: **policing** descarta o que passa do limite contratado; **shaping** segura o excesso numa fila e o libera aos poucos, trocando perda por atraso. Mecanismos como WRED e ECN começam a descartar ou marcar pacotes antes de a fila encher, pra que os fluxos TCP desacelerem aos poucos e não todos ao mesmo tempo.

Duas verdades práticas fecham o assunto. A marcação só vale dentro do domínio que você controla; na internet pública, o DSCP costuma ser ignorado ou reescrito. E toda rede com QoS precisa de uma **fronteira de confiança**, um ponto que remarca o que chega de fora. Se cada servidor puder marcar o próprio tráfego como EF, em pouco tempo todo mundo será prioridade, e prioridade pra todo mundo é prioridade pra ninguém.

### Capítulo 17: mexer na rede sem derrubar a rede (manutenção e plano de gerência)

Boa parte das quedas de rede não vem de falhas de hardware: vem de mudanças. Atualizar o sistema de um spine, trocar um cabo, aplicar uma configuração. A rede resiliente é a que permite fazer tudo isso em horário comercial sem que ninguém perceba. Algumas ferramentas tornam isso possível.

**Drenar antes de mexer.** Desligar um spine em produção funciona (a rede é redundante), mas os fluxos que passavam por ele sofrem a convergência do capítulo 3. O jeito profissional é primeiro tirar o tráfego dele com calma e só então desligá-lo. Cada protocolo tem um mecanismo pra isso: no BGP, anunciar as rotas com a community GRACEFUL_SHUTDOWN (65535:0, RFC 8326), que faz os vizinhos as preferirem por último, ou alongar o AS_PATH; no IS-IS, ligar o overload bit; no OSPF, anunciar métrica máxima nos links (o stub router, RFC 6987). O tráfego migra pros caminhos alternativos enquanto o equipamento ainda está funcionando, sem perder pacote, e quando os contadores de tráfego chegam perto de zero, a manutenção começa. Na volta, o caminho inverso: sobe, valida, e só então devolve o tráfego.

**Reiniciar o cérebro sem parar o corpo.** Roteadores modernos separam o plano de controle (o processo que roda BGP e OSPF) do plano de dados (o ASIC que encaminha). O **graceful restart** e o **NSF** (non stop forwarding) aproveitam isso: quando o processo de roteamento reinicia, o hardware continua encaminhando com as últimas rotas conhecidas, e os vizinhos aceitam esperar um pouco em vez de derrubar tudo. O **ISSU** leva a ideia à atualização de sistema sem parar o encaminhamento. Repare na tensão com o capítulo 3: o BFD quer declarar a morte do vizinho em milissegundos, e o graceful restart quer que os vizinhos tenham paciência. Os dois precisam ser configurados sabendo um do outro, senão um anula o outro.

**Proteger o plano de controle.** A CPU de um roteador é pequena perto do ASIC. Se uma enxurrada de pacotes destinados ao próprio roteador (um ataque, ou um loop mandando tráfego pra ele) saturar essa CPU, as sessões BGP e BFD param de ser atendidas, caem, e o roteador sai da rede mesmo com o hardware de encaminhamento perfeito. O **CoPP** (Control Plane Policing) limita quanto de cada tipo de tráfego pode subir pra CPU, garantindo espaço pros protocolos de roteamento.

**Uma rede pra consertar a rede.** Quando a rede de produção quebra, o engenheiro precisa de outro caminho pra chegar aos equipamentos. A **rede de gerência fora de banda** (OOB, out of band) é essa porta dos fundos: switches separados, ligados nas portas de gerência dos equipamentos, com servidores de console nas portas seriais, com link de internet próprio ou até 4G. Ela não pode depender da rede que ela existe pra consertar. Muitas das quedas mais longas da história da internet ficaram longas porque os engenheiros não conseguiam alcançar os próprios equipamentos.

**Mudanças que se desfazem sozinhas.** Alguns sistemas (o `commit confirmed` do Junos é o exemplo clássico) aplicam a configuração e, se o operador não confirmar em alguns minutos, desfazem sozinhos. Se a mudança cortou o acesso do próprio engenheiro ao equipamento, o equipamento volta ao estado anterior em vez de exigir uma viagem ao datacenter. A mesma lógica vale pra mudanças em geral: toda alteração precisa de um plano de volta escrito antes, não improvisado durante o incidente.

**Não atualize tudo ao mesmo tempo.** Aplicar a mesma versão de software ou a mesma mudança em todos os equipamentos de uma vez transforma um bug num evento global (o SRLG de software dos princípios). Mudanças vão em ondas: um equipamento, observa, um domínio de falha, observa, o resto. É o canary dos deploys de software, aplicado à rede.

### Capítulo 18: operar tudo isso sem errar (automação, validação e observabilidade)

Uma alteração de prefix-list precisa ser aplicada nos cinquenta leafs da Loja. Feita à mão, caixa por caixa, ela leva horas, e num dos leafs alguém digita um /16 onde era /24. Metade de um rack fica inalcançável. O problema não foi a pessoa: foi o processo.

O fluxo moderno se parece com desenvolvimento de software:

1. **Fonte da verdade**: um inventário (o NetBox, ou arquivos YAML descrevendo a topologia) diz o que **deveria** existir: quais leafs, quais ASNs, quais links, quais prefixos.
2. **Geração**: templates (Jinja2) transformam essa descrição nas configurações de cada equipamento. O /24 vem do inventário, não da digitação de alguém.
3. **Simulação e diff**: a ferramenta de aplicação (Ansible, Nornir) roda primeiro em modo de teste, mostrando exatamente o que mudaria em cada caixa (`--check --diff`). Ferramentas como o Batfish vão além e analisam as configurações antes de aplicá-las, respondendo perguntas como "com esta mudança, o rack 7 ainda alcança o banco ?".
4. **Aplicação gradual**: primeiro um leaf, depois o resto.
5. **Validação depois da mudança**: interfaces up, sessões BGP estabelecidas, sessões BFD de pé, os dois next hops do ECMP no hardware, alcance de ponta a ponta. E com a regra do capítulo 3: perder um caminho redundante reprova a validação, mesmo que a aplicação esteja funcionando.

Na observabilidade, a Loja aprende do jeito difícil por que o SNMP com coleta a cada cinco minutos não basta. Uma chamada de voz picotava todo dia no mesmo horário, e o gráfico de uso do link mostrava 40%. O link enchia por alguns milissegundos (os **microbursts**) e esvaziava; a média de cinco minutos apagava o pico. A **telemetria em streaming** (gNMI, com modelos OpenConfig) faz o equipamento empurrar contadores a cada poucos segundos ou menos, e aí o problema aparece. Pra responder "quem está usando o link ?", existem os registros de fluxo (sFlow por amostragem, NetFlow ou IPFIX). Pra ver o estado do BGP ao longo do tempo, existe o BMP. E testes sintéticos ativos (um ping ou uma requisição HTTP a cada segundo entre pontos importantes) medem o que o usuário sente, não o que o equipamento acha.

Por fim, o hábito que amarra os capítulos 3, 9 e 11: **injeção de falhas**. Derrubar um spine, zerar réplicas num datacenter, retirar um anúncio, e medir o que acontece, em ambiente controlado e de preferência antes de a falha acontecer sozinha. É o equivalente avançado do caminho de um pacote: só se sabe onde o pacote morre depois de matar alguma coisa de propósito e observar. Com uma ressalva honesta: um experimento curto prova que o mecanismo funciona; não prova disponibilidade anual nem cumprimento de SLO.

### Amarrando a segunda metade: o que existe por baixo de cada "um"

A primeira metade terminou com um mapa de camadas. A segunda termina com um mapa de pontos únicos: cada linha é uma coisa que, na versão de livro, existe uma vez só, e as peças que uma rede robusta coloca por baixo dela.

| Na versão de livro | Na rede robusta |
|---|---|
| Uma camada 2 grande com STP bloqueando o cabo extra | Spine-leaf roteado até o rack, todos os links ativos, falhas de L2 presas num rack |
| Um caminho até o destino | ECMP com hash por fluxo, resilient hashing, capacidade planejada pro estado degradado |
| O BGP percebe que o vizinho morreu quando o timer expira | BFD em milissegundos, caminhos reserva pré-calculados (LFA, TI-LFA, BGP PIC) |
| "O roteador escolhe o melhor caminho" | Política explícita: local preference, prepending, communities, prefix-lists, e a conferência das três tabelas (BGP, RIB, FIB) |
| Um túnel entre dois sites | MPLS com L3VPN: VRFs, RD, RT, MP-BGP, rótulos, e Segment Routing pra escolher caminhos que não compartilhem risco |
| VXLAN como túnel de camada 2 | EVPN como plano de controle: supressão de ARP, anycast gateway, multihoming de servidores |
| Um IP anunciado de vários lugares | Anúncio condicionado à saúde, histerese contra flapping, separação de norte-sul e leste-oeste |
| Um balanceador | Vários atrás de ECMP, hash consistente (Maglev), DSR, decisão consciente sobre o IP do cliente |
| Um cluster | Vários clusters com mesh, afinidade local e failover medido |
| Um provedor | AS e prefixos próprios, multihoming, peering, RPKI e filtros por vizinho |
| A rede encaminha tudo igual | QoS onde há gargalo, Ethernet sem perda onde a carga exige (RDMA) |
| Mudanças feitas à mão, na rede de produção | Drenagem antes da manutenção, rede de gerência fora de banda, automação com diff e validação, mudanças em ondas |
| Um gráfico de média a cada cinco minutos | Telemetria em streaming, testes sintéticos e injeção de falhas |

A pergunta da primeira metade era "onde o pacote morreu ?". A da segunda é a pergunta que um engenheiro de redes especialista faz antes de qualquer desenho: **quando este pedaço morrer, o que morre junto, quem percebe, em quanto tempo, e pra onde o tráfego vai ?** Cada técnica desta seção é uma resposta melhor pra uma parte dessa pergunta.

### Perguntas avançadas pra se testar

1. **Por que a Loja trocou a árvore de três camadas por spine-leaf ?** Porque o tráfego dominante virou leste-oeste e porque o STP deixava metade dos uplinks parada. No spine-leaf, qualquer servidor chega a qualquer outro em três saltos de custo igual, todos os links trabalham ao mesmo tempo via ECMP, o roteamento até o leaf confina falhas de camada 2 a um rack, e a rede cresce adicionando leafs ou spines.

2. **A sessão BGP continuou estabelecida por três minutos depois que o spine parou de encaminhar. O que faltou ?** Detecção rápida de falha. Sem BFD, o BGP depende do hold time (180 s por padrão em muitas implementações) pra perceber uma falha cinzenta, em que o link está up e o encaminhamento está morto. Com BFD a 300 ms e multiplicador 3, a detecção cai pra menos de um segundo.

3. **Por que os spines compartilham o mesmo número de AS ?** Porque o BGP recusa rotas que já contêm o próprio AS no caminho. Com um ASN comum, um caminho spine, leaf, spine é recusado, e o fabric nunca usa um leaf como atalho entre spines.

4. **Tenho dois caminhos de mesmo tamanho e o BGP só instala um. Por quê ?** ECMP no BGP precisa ser habilitado (`maximum-paths`) e, por padrão, exige AS_PATHs idênticos, não só do mesmo tamanho. Quando os ASNs intermediários diferem, é preciso relaxar a regra (`multipath-relax`).

5. **Por que o ECMP divide por fluxo e não por pacote ?** Pra não entregar pacotes fora de ordem, que o TCP interpretaria como perda. O custo é que fluxos grandes podem se concentrar num link pelo azar do hash.

6. **A rota aparece no BGP, mas o tráfego não vai pra lá. Onde olhar ?** Nas três tabelas: a do BGP, a RIB (onde outra fonte com distância administrativa menor, como uma rota estática esquecida, pode vencer) e a FIB, que é o que o hardware de fato usa.

7. **Consigo controlar por qual provedor o tráfego entra na minha rede ?** Só influenciar. O tráfego que sai você controla com local preference, porque a decisão é sua. O que entra é decidido nos roteadores dos outros, e prepending, MED ou prefixos mais específicos são pedidos que eles podem ignorar.

8. **Qual a diferença entre RD e RT ?** O RD torna única a rota de um cliente no transporte entre PEs (distingue o 10.0.0.0/8 da Loja do 10.0.0.0/8 do banco); o RT decide em quais VRFs ela é importada. Um distingue, o outro decide.

9. **Por que o roteador P da operadora não precisa conhecer as rotas da Loja ?** Porque ele encaminha por rótulo de transporte até o PE de destino. As rotas dos clientes vivem só nos PEs, dentro das VRFs, carregadas pelo MP-BGP.

10. **Por que usar RDs diferentes em cada PE pra um mesmo prefixo anycast ?** Porque com o mesmo RD as duas origens viram o mesmo prefixo, e um route reflector repassa só a melhor. Com RDs diferentes, as duas rotas chegam a todos os PEs, e o caminho reserva já está na tabela quando o principal some.

11. **O que dá errado num anycast cujo anúncio não depende da saúde do serviço ?** O site sem aplicação continua atraindo clientes e vira buraco negro. O anúncio precisa ser retirado quando não há endpoints locais saudáveis, por health check com BGP ou `externalTrafficPolicy: Local`.

12. **Por que vários balanceadores atrás de ECMP precisam de hash consistente ?** Porque quando um balanceador sai do grupo, o ECMP move fluxos entre os que sobraram. Se cada balanceador escolhesse o backend de um jeito, as conexões migradas cairiam em backends que não as conhecem e receberiam RST. Com hash consistente (Maglev), todos escolhem o mesmo backend pra mesma conexão.

13. **O que o DSR ganha e o que perde ?** Ganha banda: a resposta, que costuma ser a parte grande, não passa pelo balanceador. Perde visibilidade: o balanceador não vê a volta, então não termina TLS nem faz L7, e o tráfego assimétrico pode confundir firewalls stateful.

14. **Por que os logs mostram o IP do nó, e não o do cliente ?** Porque com `externalTrafficPolicy: Cluster` o nó que recebe o tráfego faz SNAT antes de repassar pra um pod em outro nó. `Local` (ou DSR) preserva o IP do cliente, em troca de distribuição menos uniforme.

15. **O ClusterMesh fica no caminho das requisições entre datacenters ?** Não. Ele sincroniza estado (nós, identidades, endpoints, serviços) entre os clusters; as requisições vão direto de pod a pod pela rede roteada.

16. **O RPKI teria evitado todos os incidentes de BGP ?** Não. Ele valida a origem do prefixo, o que pega sequestros com origem falsa. Vazamentos em que a origem é legítima mas o caminho não é precisam de validação de caminho (ASPA) e de filtros por vizinho.

17. **Por que redes de IA se preocupam tanto com perda, se o TCP retransmite ?** Porque o RDMA sobre Ethernet não usa TCP e sofre muito com perda, e porque operações coletivas avançam na velocidade do fluxo mais lento. Daí PFC, ECN, fabrics sem oversubscription e topologias dedicadas.

18. **Tenho dois links pra mesma cidade, de operadoras diferentes. Estou protegido ?** Não necessariamente. Se as duas fibras passam pelo mesmo duto, pela mesma ponte ou pela mesma central, uma única obra corta as duas. Redundância de verdade exige saber o caminho físico (SRLG), não só o nome da operadora.

19. **Dois links redundantes rodam a 70% cada. Qual o problema ?** Quando um cai, o outro precisa carregar 140% da própria capacidade. Links em par precisam rodar abaixo de 50% pra que o sobrevivente absorva a carga: redundância precisa caber na falha.

20. **Qual a forma certa de tirar um roteador de produção pra manutenção ?** Drenar antes: anunciar as rotas com menor preferência (GRACEFUL_SHUTDOWN no BGP, overload bit no IS-IS, métrica máxima no OSPF), esperar o tráfego migrar e só então desligar. Desligar direto também funciona numa rede redundante, mas cobra a convergência dos fluxos que estavam ali.

21. **Por que manter uma rede de gerência separada ?** Porque, quando a rede de produção quebra, ela não pode ser o único caminho pra alcançar os equipamentos que vão consertá-la. A rede fora de banda, com console e link próprio, é a porta dos fundos da casa em chamas.

22. **O link mostra 40% de uso e a voz picota. Como pode ?** Microbursts: o link enche por milissegundos e esvazia, e a média de minutos apaga o pico. Telemetria com resolução fina mostra o problema, e QoS com fila prioritária pra voz resolve.

## Nota

Assim como a revisão de armazenamento, escrevi esta como exercício de consolidação: os fundamentos de redes que uso no dia a dia, na ordem em que eu gostaria de ter aprendido, com as analogias que me fizeram as coisas clicarem, e depois o que existe por baixo quando a rede não pode parar. Redes têm a fama injusta de ser decoreba de sigla; espero que o texto mostre o contrário, que é uma pilha de ideias simples empilhadas com cuidado. Correções e discordâncias são bem vindas.
