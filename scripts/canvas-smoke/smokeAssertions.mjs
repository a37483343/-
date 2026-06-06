import { wait } from './smokeBrowser.mjs';

function describeException(exceptionDetails) {
  if (!exceptionDetails) {
    return undefined;
  }
  const description = exceptionDetails.exception?.description;
  return description || exceptionDetails.text || 'Runtime.evaluate failed.';
}

export function assertSmoke(condition, message, details) {
  if (condition) {
    return;
  }
  const suffix = details === undefined ? '' : `: ${JSON.stringify(details)}`;
  throw new Error(`${message}${suffix}`);
}

export async function evaluateOnPage(client, expression, {
  awaitPromise = false,
  timeout = 5000,
} = {}) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise,
  }, timeout);
  const exception = describeException(result.exceptionDetails);
  if (exception) {
    throw new Error(exception);
  }
  return result.result?.value;
}

export async function waitForSmokeCondition(client, expression, predicate, description, {
  attempts = 40,
  intervalMs = 250,
  timeout = 5000,
} = {}) {
  let lastValue;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      lastValue = await evaluateOnPage(client, expression, { timeout });
      if (predicate(lastValue)) {
        return lastValue;
      }
    } catch (error) {
      lastValue = { error: error.message };
    }
    await wait(intervalMs);
  }
  throw new Error(`${description} did not pass: ${JSON.stringify(lastValue)}`);
}

export function selectorExpression(selector) {
  return JSON.stringify(selector);
}

export async function waitForSelector(client, selector, description = selector, options) {
  return waitForSmokeCondition(
    client,
    `(() => Boolean(document.querySelector(${selectorExpression(selector)})))()`,
    Boolean,
    `Waiting for ${description}`,
    options,
  );
}

export async function waitForNoSelector(client, selector, description = selector, options) {
  return waitForSmokeCondition(
    client,
    `(() => !document.querySelector(${selectorExpression(selector)}))()`,
    Boolean,
    `Waiting for ${description} to disappear`,
    options,
  );
}

export async function clickSelector(client, selector, description = selector) {
  const result = await evaluateOnPage(client, `(() => {
    const element = document.querySelector(${selectorExpression(selector)});
    if (!(element instanceof HTMLElement)) {
      return { ok: false, reason: 'not-found' };
    }
    element.scrollIntoView({ block: 'center', inline: 'center' });
    element.click();
    return {
      ok: true,
      tagName: element.tagName,
      text: (element.textContent || '').trim().slice(0, 120),
      disabled: element instanceof HTMLButtonElement ? element.disabled : undefined,
    };
  })()`);
  assertSmoke(result?.ok, `Could not click ${description}`, result);
  return result;
}

