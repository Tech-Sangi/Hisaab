import { Editor } from './Editor';
import { Detail } from './Detail';
import { TransactionList } from './List';

export default function Transactions({ area }: { area: 'sales' | 'purchases' | 'editor' | 'detail' }) {
  return area === 'editor' ? (
    <Editor key={location.pathname + location.search} />
  ) : area === 'detail' ? (
    <Detail />
  ) : (
    <TransactionList area={area} />
  );
}
