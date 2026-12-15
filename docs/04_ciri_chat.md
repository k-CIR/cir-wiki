# CIRI (CIR Information Retrieval Interface)

CIRI is a chat assistant built into the wiki. It answers questions using the wiki's own content, so you can ask a question in plain language instead of hunting through pages and sections yourself.

Click the **Ask CIRI** button in the bottom right corner of the page to open the chat panel.

## What CIRI can help with

- Finding the right page or section for a topic ("Where do I find info on connecting to SPICE?")
- Step-by-step instructions ("How do I request access to the CIR server?")
- Quick definitions ("What is BIDS?")
- Who works on what ("Who knows MNE?", "What projects use 7T MRI?")

If your question is broad and could mean several things, CIRI may ask you to pick a category first instead of guessing.

## Answers and sources

CIRI only answers from what is actually written on this wiki - it does not search the internet and does not invent facts. Where it cites a page, the relevant terms in the answer become a clickable link that opens the source page in a new tab, so you can always check the original context for yourself.

If CIRI can't find a confident answer in the wiki, it will say so directly, and it will point you to the [Contribute to this wiki](03_contribute_to_wiki.md) page so you (or someone else) can add the missing information. If you give CIRI feedback on an answer, it will also be logged for review and improvement. Remember, this is a wiki - it is always a work in progress, and your contributions are welcome.

## Limitations
- CIRI only knows what is written on the wiki. If a page is outdated, missing, or unclear, CIRI's answer will be too.
- CIRI can misunderstand a question or miss an answer that technically exists on the wiki, especially for oddly phrased questions.
- wiki may be rephrased or summarized rather than quoted exactly - check the linked source page before relying on specifics like exact commands, paths, or settings.
- Obviously, CIRI is not a substitute for asking a colleague or the person responsible for a facility when something is urgent, ambiguous, or not yet documented. It is mainly intended to help you find the right page or section on the wiki.

## Feedback and logging
If you find a problem, please [contribute to the wiki](03_contribute_to_wiki.md) to fix it, submit and [issue](https://github.com/k-CIR/cir-wiki/issues) on the wikis GitHub-page, or give CIRI feedback on the answer so it can be improved.

Every answer has <svg class="ciri-feedback-icon" viewBox="0 0 1024 1024" role="img" aria-label="thumbs up"><path d="M732.535 840.826l122.182-384h-259.66l51.349-134.191c13.712-35.836 1.821-76.417-29.065-99.185l-37.275-27.477L379.41 456.826h-42.343v384h395.468z m76.587 40.738c-8.45 26.559-33.117 44.595-60.987 44.595H251.734V371.492h85.658l187.78-244.114c21.24-27.612 60.662-33.165 88.703-12.495l54.099 39.879c61.771 45.534 85.555 126.698 58.129 198.37l-7.025 18.36h135.639c57.754 0 98.828 56.172 81.317 111.207L809.122 881.564z m-706.721 44.595V371.492h85.333v554.667h-85.333z"></path></svg> / <svg class="ciri-feedback-icon" viewBox="0 0 1024 1024" role="img" aria-label="thumbs down"><path d="M287.199 192L165.017 576h259.66l-51.349 134.19c-13.712 35.836-1.82 76.418 29.065 99.185l37.275 27.477L640.324 576h42.343V192H287.199z m-76.587-40.738c8.45-26.559 33.117-44.595 60.987-44.595H768v554.666h-85.658l-187.78 244.115c-21.24 27.611-60.662 33.164-88.703 12.494l-54.099-39.879c-61.771-45.534-85.555-126.697-58.129-198.369l7.025-18.361H165.017c-57.754 0-98.828-56.171-81.317-111.207l126.912-398.864z m706.721-44.595v554.666H832V106.667h85.333z"></path></svg> buttons - use them to tell us whether an answer was useful or not. A thumbs-down lets you add a short comment about what was wrong or missing, which helps prioritize what to fix or document better.

Conversations with CIRI are logged for development purposes, never paste sensitive personal information into chatbots on the internet.
