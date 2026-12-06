import { useParams } from 'react-router';
import { Screen } from '../../ui';

/** Storskærm at `/tv/:code`. Placeholder for #49. */
export function Tv() {
  const { code } = useParams();
  return (
    <Screen title="Storskærm">
      <p>Storskærmen til rum {code?.toUpperCase()} er på vej.</p>
    </Screen>
  );
}
