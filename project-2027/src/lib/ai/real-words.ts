/**
 * Palavras comuns do português que ficam a uma ou duas letras de uma palavra do app ("minha" e
 * "manhã", "filha" e "ficha", "serve" e "série"). A correção de digitação nunca mexe nelas.
 * Saíram das 40 mil palavras mais frequentes do português, comparadas com o vocabulário de words.ts.
 */
export const REAL_WORDS: ReadonlySet<string> = new Set(
  `
acabamento academias academica acenda adiciona adicionada adicionado adicionais adicional adicionam adicionaram adicionei adicionou adversario
afogamento agende agosto agravamento alargamento alegria alegrias alinhamento almocos alocar alojamento amanda aniversarios apaga apagam apagao apanha
aparecida aparecido apegar aprisionar aproxima aquando aranha arranha arrendar atenda bebida cacada cacado cache cafes calcada calcado calendarios
caminhadas caminhando caminhava canada cancao cancele canela cansaco cansadas cansados cansando cantada cantado caras cargo cargos carla carma carta
cartas cartaz casada casado cassado causada causado cerne comando comem comenda comento comes comeu comia comica comidas comido comoda comparar compra
comprasse compre comprem comprimido comprimidos compro consultar consultas consulte convenhamos conversacoes conversado conversam conversao conversar
conversas converse converso corda correndo correr correria corria corridas corrido corrija cozer cozinha cozinhas criam criara crias dentistas
descalco descansada descansado descansam descanse descartar descascar descaso descontar despesa devolucao dispensa domingao domingos dominio domino
dormi dormia dormido dormiu espessa esquecam esquecas esquecera esquecia esquema evolui evoluido evoluiu excluindo exercitos exorcismo faixa faixas
fecha ficas filas filha filhas finas fitas fixas fixos folha folia foque forme fosse gasto gastos geladeiras gesto gosta goste gostos gostou hidratado
horaria janela jantei juntar lancar lance lanchas lanchei lanches lebre lembrando lembrara lembrasse lembrei lembrem lembro malha mancha manda manga
manhas mania mansa manta marca marcadas marcador marcados marcam marcando marcas marcava marchar marco mascar medida mercador mercados mesas minha
musculoso noutra noutro objectivo objectivos objetiva objetivas ocorrida organicas organismo organiza organizada organizado organizador organizam
organizaram organizava organizou ostra outras outros pagar parecia parecidas parecidos pedida pendentes penitencia pertencia prefira prefixo preparam
prepare preparou primeiras primeiros progressao progressivo progressos prontinho proximas proximos prudencia quanta quantas quarta quarto quartos
quinta quinto rapidas rapidos rapina record recorda recordo recorre recorte recortes recuperada recuperadas recuperado recuperando recuperaram
reeleicao regulatorio rejeicao rejeita relatorios remuneracao repetidos repetimos respeita resume resumos retencoes reunia reuniam reunido revolucao
rosto sabados sabao sabido safado segunda segundo semanal semanas serei seres seria serias serio serios serrana serve sexta sexto sonho sonhos suino
tamanha tarifa tarifas terca terceiros terminando terreiro treinado treinador treinados treinam trena treno ultimas ultimos zorro
`
    .trim()
    .split(/\s+/),
);
