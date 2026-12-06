import { mount } from "svelte";
import App from "./App.svelte";
import { pwa } from "./lib/pwa.svelte.ts";
import "@fontsource-variable/fredoka/wght.css";
import "./app.css";

pwa.init();
mount(App, { target: document.getElementById("app")! });
