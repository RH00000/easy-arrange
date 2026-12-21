import { render } from "preact";
import { App } from "./app";
import "@fontsource-variable/jost/index.css";
import "./styles.css";

render(<App />, document.getElementById("app")!);
