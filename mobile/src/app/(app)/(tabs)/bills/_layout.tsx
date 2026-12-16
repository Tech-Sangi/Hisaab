import { Stack } from 'expo-router';
import { useStackOptions } from '../../../../ui/nav';

/* Each tab has its own native stack, so it keeps its place when you switch tabs and back. */
export default function TabStack() {
  return <Stack screenOptions={useStackOptions()}/>;
}
