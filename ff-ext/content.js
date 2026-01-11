(function() {
    'use strict';

    // --- Configuration ---
    const log = (message) => console.log(`[Gemini Extension] ${message}`);
    const SELECTORS = {
        // Target the editor div or the paragraph inside it
        PROMPT_INPUT: '.ql-editor[contenteditable="true"]', 
        SUBMIT_BUTTON: 'button[aria-label="Send message"]',
        // Target the button *inside* the trigger container for better click reliability
        MODEL_MENU_TRIGGER_BTN: 'div[data-test-id="bard-mode-menu-button"] button',
        MODEL_OPTIONS: {
            fast: 'button[data-test-id="bard-mode-option-fast"]',
            thinking: 'button[data-test-id="bard-mode-option-thinking"]',
            pro: 'button[data-test-id="bard-mode-option-pro"]'
        }
    };

    // State variables (local to this execution context)
    let currentPrompt = null;
    let targetModel = null;

    log('Script initialized (document-start).');

    // --- Early Execution: Extract params and clean URL ---
    const currentUrl = new URL(window.location.href);
    const promptValue = currentUrl.searchParams.get('prompt');
    const modelValue = currentUrl.searchParams.get('model');

    if (promptValue || modelValue) {
        if (promptValue) {
            log(`Found 'prompt': "${promptValue}"`);
            currentPrompt = promptValue;
            currentUrl.searchParams.delete('prompt');
        }
        if (modelValue) {
            log(`Found 'model': "${modelValue}"`);
            targetModel = modelValue.toLowerCase();
            currentUrl.searchParams.delete('model');
        }

        // Clean URL in history so the user sees a nice clean address bar
        const cleanUrl = currentUrl.pathname + currentUrl.search + currentUrl.hash;
        history.replaceState(null, '', cleanUrl);
        log(`🧹 URL cleaned. New URL: ${cleanUrl}`);
    }

    // --- Helpers ---

    function wait(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    // Simulates a full "human" click (MouseDown -> MouseUp -> Click)
    // Required for Angular/Material dropdowns to register the action.
    function simulateClick(element) {
        ['mousedown', 'mouseup', 'click'].forEach(eventType => {
            element.dispatchEvent(new MouseEvent(eventType, {
                bubbles: true,
                cancelable: true,
                view: window
            }));
        });
    }

    function waitForElement(selector, root = document.body) {
        return new Promise((resolve) => {
            const el = root.querySelector(selector);
            if (el) return resolve(el);
            const observer = new MutationObserver((mutations, obs) => {
                const el = root.querySelector(selector);
                if (el) {
                    obs.disconnect();
                    resolve(el);
                }
            });
            observer.observe(root, { childList: true, subtree: true });
        });
    }

    // --- Logic ---

    async function selectModel(modelName) {
        if (!modelName || !SELECTORS.MODEL_OPTIONS[modelName]) return;

        log(`⚙️ Switching model to: ${modelName}`);

        // 1. Find and click the menu trigger
        const triggerBtn = await waitForElement(SELECTORS.MODEL_MENU_TRIGGER_BTN);
        simulateClick(triggerBtn);

        // 2. Wait for the overlay to appear
        await wait(300);

        // 3. Find the specific option button (usually in a CDK overlay at body root)
        const optionSelector = SELECTORS.MODEL_OPTIONS[modelName];
        const optionBtn = await waitForElement(optionSelector, document.body);

        // 4. Click the option
        log(`✅ Clicking option: ${modelName}`);
        simulateClick(optionBtn);

        // 5. Wait for menu to close/UI to settle
        await wait(500);
    }

    async function prefillThenSubmit(textToFill) {
        log('🕵️‍♂️ Waiting for input field...');
        const editorDiv = await waitForElement(SELECTORS.PROMPT_INPUT);
        
        // Gemini often expects text in the <p> tag inside the editor
        const pTag = editorDiv.querySelector('p');
        const targetElement = pTag || editorDiv;

        log('✅ Input field found. Injecting text...');
        
        // 1. Focus the editor
        editorDiv.focus();

        // 2. Set text
        targetElement.textContent = textToFill;

        // 3. IMPORTANT: Dispatch 'input' event so the framework sees the change
        // This unlocks the send button internally
        editorDiv.dispatchEvent(new InputEvent('input', {
            bubbles: true,
            inputType: 'insertText',
            data: textToFill
        }));

        log('📝 Text injected and input event fired.');

        // 4. Wait for submit button to be enabled
        const submitButton = await waitForElement(SELECTORS.SUBMIT_BUTTON);

        // Polling to ensure button is actually enabled (sometimes takes a ms after input event)
        let attempts = 0;
        const checkAndClick = setInterval(() => {
            attempts++;
            if (!submitButton.disabled) {
                clearInterval(checkAndClick);
                log('🚀 Submit button enabled. Clicking...');
                simulateClick(submitButton);
            } else if (attempts > 20) { // 2 seconds timeout
                clearInterval(checkAndClick);
                log('❌ Submit button never became enabled.');
            }
        }, 100);
    }

    // --- Main Execution ---
    document.addEventListener('DOMContentLoaded', async () => {
        log('DOMContentLoaded fired.');

        // Execute sequentially: Switch Model -> Then Fill Prompt
        if (targetModel) {
            await selectModel(targetModel);
        }

        if (currentPrompt) {
            await prefillThenSubmit(currentPrompt);
        }
    });

})();
