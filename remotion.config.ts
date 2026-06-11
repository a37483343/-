import { Config } from '@remotion/cli/config';
import { existsSync } from 'node:fs';

const localChromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

Config.setEntryPoint('remotion/index.ts');
Config.setShouldOpenBrowser(false);
Config.setDelayRenderTimeoutInMilliseconds(120000);

if (existsSync(localChromePath)) {
  Config.setBrowserExecutable(localChromePath);
}
