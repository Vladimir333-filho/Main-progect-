import React from 'react';
import {
  BookOpen,
  Store,
  Package,
  ArrowLeftRight,
  BarChart3,
  Users,
  Layers,
  Calculator,
  ShieldCheck,
  FileSpreadsheet,
  AlertTriangle,
  History,
} from 'lucide-react';

const GuideSection: React.FC<{
  number: number;
  title: string;
  icon: React.ElementType;
  children: React.ReactNode;
}> = ({ number, title, icon: Icon, children }) => (
  <section className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:p-6">
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-base font-black text-emerald-700">
      {number}
    </div>
    <div className="min-w-0 space-y-2">
      <h3 className="flex items-center gap-2 text-base font-bold text-slate-900 sm:text-lg">
        <Icon className="h-5 w-5 shrink-0 text-emerald-600" />
        {title}
      </h3>
      <div className="space-y-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
        {children}
      </div>
    </div>
  </section>
);

export const UserGuide: React.FC = () => {
  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      <header className="rounded-2xl bg-slate-900 p-6 text-white shadow-xl sm:p-8">
        <div className="flex items-start gap-3.5 sm:items-center">
          <div className="shrink-0 rounded-2xl bg-emerald-500 p-3 text-slate-950">
            <BookOpen className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-xl font-black sm:text-2xl">
              Guia de Utilização — Gestão de Estoque Pro
            </h2>
            <p className="mt-1 text-xs text-slate-300 sm:text-sm">
              Orientações práticas para registar produtos, controlar movimentos e acompanhar os resultados da loja.
            </p>
          </div>
        </div>
      </header>

      <div className="space-y-4">
        <GuideSection number={1} title="Configuração da Loja" icon={Store}>
          <p>
            O Administrador deve começar por confirmar o nome da loja, localização, responsável,
            contacto, moeda e margem de lucro padrão no módulo <strong>Configuração da Loja</strong>.
            Estes dados identificam a empresa nos ecrãs e relatórios.
          </p>
        </GuideSection>

        <GuideSection number={2} title="Categorias e cadastro de produtos" icon={Package}>
          <p>
            Organize os artigos por categorias e, em seguida, registe cada produto com código,
            nome, categoria, unidade base, quantidade inicial, estoque mínimo, preço de custo
            e regra ou preço de venda.
          </p>
          <p>
            A unidade base é a unidade usada para contar o estoque. Defina o estoque mínimo
            de acordo com a quantidade a partir da qual pretende receber um alerta.
          </p>
        </GuideSection>

        <GuideSection number={3} title="Embalagens de compra e venda" icon={Layers}>
          <p>
            As embalagens são opcionais. Só as configure quando compra ou vende o mesmo produto
            em formatos diferentes. Indique o nome do formato e quantas unidades base contém;
            não introduza o preço neste campo.
          </p>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="font-semibold text-slate-700">Exemplo de conversão</p>
            <p>
              Se a unidade base for “garrafa” e uma grade tiver 24 garrafas, configure “Grade”
              com fator 24. O sistema mantém o estoque em garrafas e converte a quantidade
              quando a grade for seleccionada numa entrada ou saída.
            </p>
          </div>
          <p>
            Pode configurar formatos de compra e de venda separadamente. Se não utiliza
            embalagens, mantenha estas listas vazias.
          </p>
        </GuideSection>

        <GuideSection number={4} title="Entradas, custos e método FIFO/LIFO" icon={Calculator}>
          <p>
            Ao registar uma entrada, escolha o produto, indique a quantidade recebida e informe
            o custo real de aquisição. Se seleccionar uma embalagem, o sistema converte o custo
            e a quantidade para a unidade base.
          </p>
          <p>
            O método <strong>FIFO</strong> considera primeiro o custo dos lotes mais antigos.
            O método <strong>LIFO</strong> considera primeiro o custo dos lotes mais recentes.
            Registe o custo correcto em cada compra para que o CMV e o lucro calculado sejam
            fiáveis.
          </p>
        </GuideSection>

        <GuideSection number={5} title="Saídas e controlo de estoque" icon={ArrowLeftRight}>
          <p>
            Registe as saídas para vendas ou outras retiradas, seleccionando o formato utilizado
            e a quantidade. Quando disponível, informe o valor real da venda para permitir o
            cálculo da receita e do lucro bruto.
          </p>
          <p>
            Pode acrescentar uma referência, número de factura, cliente ou observação. O sistema
            bloqueia saídas superiores ao estoque disponível e apresenta a quantidade actual.
          </p>
        </GuideSection>

        <GuideSection number={6} title="Estornos e histórico" icon={History}>
          <p>
            Se uma movimentação precisar de correcção, utilize a opção <strong>Estorno</strong>
            no histórico. O estorno regista uma operação inversa e actualiza o estoque; não apaga
            o movimento original nem o respectivo registo de auditoria.
          </p>
          <p>
            Aguarde a confirmação do resultado antes de tentar novamente. O sistema protege
            contra estornos duplicados.
          </p>
        </GuideSection>

        <GuideSection number={7} title="Alertas e relatórios financeiros" icon={BarChart3}>
          <p>
            Acompanhe no Dashboard e nos relatórios os produtos em situação <strong>OK</strong>,
            <strong> BAIXO</strong> ou <strong> FORA</strong>. Reveja os alertas e planeie as
            reposições antes de ficar sem mercadoria.
          </p>
          <p>
            O relatório financeiro apresenta o valor do estoque ao custo, o
            <strong> CMV — Custo das Mercadorias Vendidas</strong>, a receita das vendas com
            custo conhecido e o lucro bruto realizado.
          </p>
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Vendas históricas sem custo de lote conhecido são identificadas separadamente
              e não entram no lucro bruto realizado. Não interprete esse valor como lucro
              confirmado.
            </p>
          </div>
        </GuideSection>

        <GuideSection number={8} title="Utilizadores e permissões" icon={Users}>
          <p>
            O Administrador da Loja gere a configuração e os utilizadores. Os Operadores
            executam as tarefas operacionais permitidas, como consultar produtos e registar
            entradas e saídas. Cada pessoa deve utilizar a sua própria conta.
          </p>
          <p>
            Em caso de esquecimento, utilize a opção de recuperação apresentada no ecrã inicial
            e siga as instruções disponíveis na aplicação.
          </p>
        </GuideSection>

        <GuideSection number={9} title="Importação e exportação" icon={FileSpreadsheet}>
          <p>
            A Gestão de Estoque permite importar produtos através de ficheiros Excel ou CSV
            e exportar dados e relatórios nos formatos disponibilizados em cada módulo.
            Antes de importar, confirme os códigos, unidades e preços para evitar registos
            incorrectos ou duplicados.
          </p>
          <p>
            Os relatórios podem ser exportados em PDF, Excel ou CSV. Guarde os ficheiros
            exportados num local seguro e partilhe-os apenas com pessoas autorizadas.
          </p>
        </GuideSection>

        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            <div className="space-y-1">
              <h3 className="font-bold text-emerald-950">Boa prática de utilização</h3>
              <p className="text-xs leading-relaxed text-emerald-900 sm:text-sm">
                Registe cada compra e saída no momento em que acontece, utilize os custos reais
                e reveja periodicamente o histórico. Não partilhe senhas ou PINs e termine a
                sessão quando utilizar um dispositivo partilhado.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
