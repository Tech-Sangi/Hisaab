import { isFinance } from '../../../../lib/kinds';
import { useApp } from '../../../../lib/session';
import { FinanceHome } from '../../../../features/home/FinanceHome';
import { SalesHome } from '../../../../features/home/SalesHome';
import { WarehouseHome } from '../../../../features/home/WarehouseHome';

/* Home is different for each role: the owner's position, the counter, or the warehouse floor. */
export default function Home() {
  const { me } = useApp();
  if (isFinance(me)) return <FinanceHome/>;
  if (me.role === 'Warehouse') return <WarehouseHome/>;
  return <SalesHome/>;
}
