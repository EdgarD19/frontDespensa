import PageHeader from "../../../components/ui/PageHeader";
import CompraEspontanea from "./CompraEspontanea";

export default function RegistroFactura() {
  return (
    <div className="space-y-6">
      <PageHeader backTo="/compras" title="Nueva compra" />
      <CompraEspontanea />
    </div>
  );
}
