import { Redirect } from 'expo-router';

/* The + tab opens the New sheet instead of a screen; reaching this route directly goes home. */
export default function NewTab() {
  return <Redirect href="/"/>;
}
