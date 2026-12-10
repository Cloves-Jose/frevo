import { TrafficProvider } from "./traffic/TrafficProvider";

// A casca do painel: as telas entram aqui quando forem projetadas, e leem o tráfego pelo useTrafficState.
export function App() {
    return (
        <TrafficProvider>
            <main />
        </TrafficProvider>
    );
}
