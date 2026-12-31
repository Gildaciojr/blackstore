import { Database, HardDrive, Lock, Scale, Share2, UserCheck, Clock, Target, Mail } from "lucide-react";
import VisitPreference from "@/components/legal/VisitPreference";
import LegalPage, { textLink, type LegalSection } from "@/components/legal/LegalPage";
import { mailtoLink, STORE_EMAIL } from "@/lib/contact";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(
  "Política de Privacidade",
  "Quais dados a Blackstore trata, para quê, com quem compartilha e como exercer seus direitos previstos na LGPD.",
);

const sections: LegalSection[] = [
  {
    id: "dados",
    title: "Quais dados tratamos",
    icon: Database,
    content: (
      <>
        <ul>
          <li><strong>Cadastro:</strong> nome, sobrenome, e-mail, senha e, se você informar, telefone.</li>
          <li><strong>Pagamento:</strong> CPF, pedido no perfil antes de pagar.</li>
          <li><strong>Entrega:</strong> nome do destinatário, endereço e CEP.</li>
          <li><strong>Compras:</strong> itens, tamanhos, valores, cupons, frete, situação e rastreio dos pedidos e a sacola da conta.</li>
          <li><strong>Pagamentos:</strong> forma, situação e identificadores da transação; no cartão, nome impresso, número de parcelas, bandeira e 4 últimos dígitos; no PIX, o código de cobrança.</li>
          <li><strong>Acesso e recuperação de senha:</strong> a senha e os códigos de recuperação são guardados apenas como resumos criptográficos (hash).</li>
          <li><strong>Avaliações:</strong> nota e comentário de compras entregues. Publicamente aparece apenas o seu primeiro nome.</li>
          <li><strong>Comunidade:</strong> a foto que você decide enviar, a peça e o pedido ligados a ela, a data e a versão da autorização e, se você permitir, o seu primeiro nome. A loja também pode adicionar fotos de pessoas adultas que autorizaram a publicação fora do site; nesse caso guardamos a foto, a data e o responsável pela confirmação dessa autorização e, se a pessoa permitir, o nome, o Instagram e a peça usada. Removemos da foto os dados gravados pela câmera, como a localização.</li>
          <li><strong>Atendimento:</strong> o que você nos envia por WhatsApp ou e-mail.</li>
          <li><strong>Dados técnicos:</strong> endereço IP e informações da conexão, usados para segurança e para limitar tentativas na recuperação de senha e o excesso de pedidos.</li>
          <li><strong>Visitas à loja:</strong> um código aleatório criado neste navegador, sem o seu nome ou a sua conta, o horário de início e da última atividade de cada visita, a quantidade de páginas abertas, o tipo aproximado de aparelho (celular, computador ou tablet) e de onde a visita chegou (por exemplo Instagram, Google ou acesso direto), se por anúncio e o nome da campanha do link. Não registramos quais páginas você abriu, o endereço delas nem o seu endereço IP nessas estatísticas.</li>
        </ul>
        <p>
          O número completo do cartão e o código de segurança são criptografados no seu navegador pela
          ferramenta do PagBank. Nosso sistema não os armazena.
        </p>
      </>
    ),
  },
  {
    id: "finalidades",
    title: "Finalidades e bases legais",
    icon: Target,
    content: (
      <ul>
        <li><strong>Execução do contrato</strong> (art. 7º, V, da LGPD): criar a conta, processar pedidos e pagamentos, entregar e atender você.</li>
        <li><strong>Obrigação legal ou regulatória</strong> (art. 7º, II): registros fiscais, contábeis e de consumo.</li>
        <li><strong>Exercício regular de direitos</strong> (art. 7º, VI): comprovar transações e responder a reclamações e disputas.</li>
        <li><strong>Legítimo interesse</strong> (art. 7º, IX): proteger contas, prevenir abusos, exibir avaliações de compras verificadas e saber quantas pessoas visitam a loja, com estatísticas próprias às quais você pode se opor.</li>
        <li><strong>Consentimento</strong> (art. 7º, I): publicar sua foto somente na Comunidade do site, depois da aprovação da loja. Participar é opcional, as fotos devem mostrar apenas pessoas adultas que autorizaram a publicação, e você pode retirar a autorização depois. Ela não vale para anúncios pagos, redes sociais ou campanhas externas. Quando a foto é adicionada pela loja, é a loja que confirma ter recebido a autorização de quem aparece, inclusive para mostrar nome ou Instagram.</li>
      </ul>
    ),
  },
  {
    id: "compartilhamento",
    title: "Com quem compartilhamos",
    icon: Share2,
    content: (
      <>
        <ul>
          <li><strong>PagBank (PagSeguro):</strong> nome, e-mail, CPF, telefone, dados do pedido e o cartão criptografado, para processar o pagamento. A ferramenta de pagamento do PagBank é carregada pelo site, e o PagBank trata dados conforme a política dele.</li>
          <li><strong>ViaCEP:</strong> somente o CEP digitado, para preencher o endereço.</li>
          <li><strong>Correios ou transportadoras:</strong> os dados necessários para a entrega.</li>
          <li><strong>Provedores de hospedagem e de e-mail:</strong> para manter o site e, quando o recurso estiver ativo, enviar o código de recuperação de senha.</li>
          <li><strong>Autoridades:</strong> quando houver obrigação legal ou ordem competente.</li>
        </ul>
        <p>
          Não vendemos seus dados. Os links
          para WhatsApp e Instagram levam a serviços com políticas próprias.
        </p>
      </>
    ),
  },
  {
    id: "navegador",
    title: "Cookies e armazenamento no navegador",
    icon: HardDrive,
    content: (
      <>
        <p>Usamos o armazenamento do seu aparelho para a loja funcionar:</p>
        <ul>
          <li>um cookie e um registro local de sessão, para manter você conectado por até 7 dias;</li>
          <li>dados básicos da conta, sacola de visitante, cupom, frete escolhido e andamento do pagamento;</li>
          <li>favoritos, guardados só neste navegador;</li>
          <li>um código aleatório para contar as visitas, trocado a cada 90 dias;</li>
          <li>produtos vistos recentemente, exibidos por até 30 dias;</li>
          <li>avisos já dispensados e parâmetros de campanha presentes no link de entrada, mantidos na aba. Para a contagem de visitas, só o nome do site de origem e a origem, o tipo e o nome da campanha são enviados à loja; identificadores de anúncio não são enviados.</li>
        </ul>
        <p>
          A loja não usa hoje Google Analytics, Meta Pixel nem ferramentas próprias de publicidade. Você
          pode apagar esses dados nas configurações do navegador; isso encerra a sessão e limpa
          favoritos e histórico.
        </p>
        <p>
          <strong>Contagem de visitas.</strong> É feita pela própria loja, só para saber quantas pessoas
          acessam o site e de onde chegam. Ela se baseia no legítimo interesse, e não é compartilhada, usada em anúncios nem ligada à sua conta ou aos seus
          pedidos. Se você recusar, ou se o navegador enviar o sinal de privacidade (GPC) ou &ldquo;não
          rastrear&rdquo;, o código é apagado deste aparelho e o acesso entra apenas nos totais, sem
          identificar o navegador. A escolha vale para este navegador.
        </p>
        <VisitPreference />
      </>
    ),
  },
  {
    id: "seguranca",
    title: "Segurança",
    icon: Lock,
    content: (
      <p>
        Adotamos medidas como conexão criptografada, senhas guardadas em hash, controle de acesso e
        limite de tentativas na recuperação de senha. Nenhum sistema é totalmente imune a riscos. Se suspeitar de uso indevido
        da sua conta, redefina a senha e nos avise.
      </p>
    ),
  },
  {
    id: "retencao",
    title: "Por quanto tempo guardamos",
    icon: Clock,
    content: (
      <>
        <p>
          Os dados de conta e de pedidos são mantidos para atender você e cumprir prazos legais fiscais,
          de consumo e de defesa em processos. Hoje a loja não faz exclusão nem anonimização automática
          desses dados: pedidos de exclusão são analisados um a um pelo canal de privacidade.
        </p>
        <p>
          As estatísticas de visitas são apagadas do sistema depois de 100 dias. O código guardado no
          navegador vale por até 90 dias.
        </p>
        <p>
          Você pode retirar uma foto da Comunidade quando quiser, em Minha conta &gt; Meus looks. Ela
          deixa de ser exibida na loja e os arquivos são apagados do sistema; o registro da autorização
          e da retirada é mantido. Se a sua foto foi adicionada pela loja, ou se você não tem conta,
          peça a retirada pelo canal de privacidade: o efeito é o mesmo. Fotos recusadas ou retiradas pela loja são apagadas do sistema depois
          de 30 dias. Cópias de segurança podem conter a foto por mais tempo, e não controlamos cópias
          feitas por outras pessoas enquanto ela esteve pública.
        </p>
      </>
    ),
  },
  {
    id: "direitos",
    title: "Seus direitos",
    icon: UserCheck,
    content: (
      <>
        <p>Pela LGPD (art. 18), você pode pedir:</p>
        <ul>
          <li>confirmação do tratamento e acesso aos seus dados;</li>
          <li>correção de dados incompletos ou desatualizados;</li>
          <li>anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desacordo com a lei;</li>
          <li>portabilidade e informação sobre compartilhamentos;</li>
          <li>eliminação dos dados tratados com consentimento, informação sobre a recusa e revogação, quando essa for a base;</li>
          <li>oposição a tratamento irregular.</li>
        </ul>
        <p>
          Alguns registros precisam ser mantidos por lei mesmo após um pedido de exclusão. Você também
          pode apresentar reclamação à Autoridade Nacional de Proteção de Dados (ANPD).
        </p>
      </>
    ),
  },
  {
    id: "contato",
    title: "Solicitações de privacidade",
    icon: Mail,
    content: (
      <p>
        Envie seu pedido para{" "}
        <a href={mailtoLink("Privacidade: meus dados")} className={textLink}>{STORE_EMAIL}</a>. Para
        proteger você, podemos pedir a confirmação de que a conta é sua. É um canal de atendimento
        verificado periodicamente pelo proprietário da BLACKSTORE.
      </p>
    ),
  },
  {
    id: "mudancas",
    title: "Alterações desta política",
    icon: Scale,
    content: (
      <p>
        Podemos atualizar este texto quando a loja ou a lei mudarem. A data no topo indica a versão em
        vigor.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      path="/privacidade"
      eyebrow="Seus dados"
      title="Política de Privacidade"
      intro={<p>Explicamos aqui, de forma direta, quais dados a loja Blackstore trata e por quê.</p>}
      sections={sections}
      subject="Privacidade e dados pessoais"
      updated={{ iso: "2026-12-30", label: "30 de dezembro de 2026" }}
    />
  );
}
