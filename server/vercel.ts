import { createApp } from "./app.js";
import { connect } from "./db/client.js";

export const app = createApp(connect());
