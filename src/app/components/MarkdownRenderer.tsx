import type { JSX } from 'react';
import React from 'react';

interface MarkdownRendererProps {
    content: string;
}

const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content }) => {
    // Parses inline styling like links, bold, italics, math, and inline code
    const renderLineContent = (line: string): (string | JSX.Element)[] => {
        const linkRegex = /\[([^\]]+)\]\(([^)]+)\)/g;
        const boldRegex = /\*\*([^*]+)\*\*/g;
        const italicRegex = /\*([^*]+)\*/g;
        const inlineMathRegex = /\$([^$]+)\$/g;
        const inlineCodeRegex = /`([^`]+)`/g;

        let elements: (string | JSX.Element)[] = [line];

        const applyRegex = (
            arr: (string | JSX.Element)[],
            regex: RegExp,
            transform: (match: RegExpExecArray) => JSX.Element
        ) => {
            return arr.flatMap((part) => {
                if (typeof part !== 'string') return [part];
                const newParts: (string | JSX.Element)[] = [];
                let lastIndex = 0;
                let match;
                while ((match = regex.exec(part)) !== null) {
                    if (match.index > lastIndex) {
                        newParts.push(part.substring(lastIndex, match.index));
                    }
                    newParts.push(transform(match));
                    lastIndex = match.index + match[0].length;
                }
                if (lastIndex < part.length) {
                    newParts.push(part.substring(lastIndex));
                }
                return newParts;
            });
        };

        // 1. Process Links
        elements = applyRegex(elements, linkRegex, (match) => (
            <a key={match[2] + match.index} href={match[2]} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline hover:text-blue-800">
                {match[1]}
            </a>
        ));

        // 2. Process Bold (**text**)
        elements = applyRegex(elements, boldRegex, (match) => (
            <strong key={match.index}>{match[1]}</strong>
        ));

        // 3. Process Italics (*text*) - Done AFTER bold to prevent conflicts
        elements = applyRegex(elements, italicRegex, (match) => (
            <em key={match.index} className="italic">{match[1]}</em>
        ));

        // 4. Process Inline Math ($O(n)$)
        elements = applyRegex(elements, inlineMathRegex, (match) => (
            <span key={match.index} className="font-serif italic font-medium text-[#9929EA] dark:text-[#CC66DA]">
                {match[1]}
            </span>
        ));

        // 5. Process Inline Code (`code`)
        elements = applyRegex(elements, inlineCodeRegex, (match) => (
            <code key={match.index} className="px-1.5 py-0.5 rounded-md bg-slate-200 dark:bg-slate-700 font-mono text-sm text-pink-600 dark:text-pink-400">
                {match[1]}
            </code>
        ));

        return elements;
    };

    const lines = content.split('\n');
    const rootElements: JSX.Element[] = [];
    const listStack: { items: JSX.Element[]; indent: number }[] = [];

    // Regex definitions
    const listItemRegex = /^(\s*)([\*\-\+]|\d+\.)\s+(.*)/;
    const headingRegex = /^(#{1,6})\s+(.*)/;

    // State for tracking multi-line code blocks
    let inCodeBlock = false;
    let codeLanguage = '';
    let codeContent: string[] = [];

    const closeLists = (targetIndent: number) => {
        while (listStack.length > 0 && listStack[listStack.length - 1].indent >= targetIndent) {
            const finishedList = listStack.pop()!;
            const listElement = (
                <ul key={`list-${rootElements.length}-${listStack.length}`} className="list-disc list-inside my-1 ml-4 space-y-1">
                    {finishedList.items}
                </ul>
            );

            if (listStack.length > 0) {
                const parentList = listStack[listStack.length - 1];
                const lastItem = parentList.items[parentList.items.length - 1];
                const children = React.Children.toArray(lastItem.props.children);
                children.push(listElement);
                parentList.items[parentList.items.length - 1] = React.cloneElement(lastItem, {}, ...children);
            } else {
                rootElements.push(listElement);
            }
        }
    };

    lines.forEach((line, index) => {
        // --- 1. Check for Code Block Markers ---
        const codeBlockMatch = line.match(/^```(.*)/);

        if (codeBlockMatch) {
            if (inCodeBlock) {
                // End of code block
                inCodeBlock = false;
                rootElements.push(
                    <div key={`code-${index}`} className="my-4 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 shadow-sm bg-slate-100 dark:bg-[#111111]">
                        {codeLanguage && (
                            <div className="bg-slate-200 dark:bg-[#000000] text-xs text-slate-600 dark:text-slate-400 px-4 py-2 uppercase font-bold tracking-wider border-b border-slate-300 dark:border-slate-700">
                                {codeLanguage}
                            </div>
                        )}
                        <pre className="p-4 overflow-x-auto text-sm font-mono text-slate-800 dark:text-slate-300">
                            <code>{codeContent.join('\n')}</code>
                        </pre>
                    </div>
                );
                codeContent = [];
                codeLanguage = '';
            } else {
                // Start of code block
                closeLists(0);
                inCodeBlock = true;
                codeLanguage = codeBlockMatch[1].trim();
            }
            return; // Skip standard markdown parsing for this marker line
        }

        // --- 2. If inside a code block, just push raw text ---
        if (inCodeBlock) {
            codeContent.push(line);
            return;
        }

        // --- 3. Standard Markdown Parsing ---
        const listMatch = line.match(listItemRegex);
        const headingMatch = line.match(headingRegex);

        if (headingMatch) {
            closeLists(0);
            const level = headingMatch[1].length;
            const textContent = headingMatch[2];

            const headingStyles: Record<number, string> = {
                1: "text-2xl font-bold mt-6 mb-3",
                2: "text-xl font-bold mt-5 mb-2",
                3: "text-lg font-semibold mt-4 mb-2 text-purple-700 dark:text-[#CC66DA]",
                4: "text-base font-semibold mt-3 mb-1",
                5: "text-sm font-semibold mt-2 mb-1",
                6: "text-xs font-semibold mt-2 mb-1 uppercase tracking-wider text-slate-500",
            };

            const HeadingTag = `h${level}` as keyof JSX.IntrinsicElements;

            rootElements.push(
                React.createElement(
                    HeadingTag,
                    { key: index, className: headingStyles[level] },
                    renderLineContent(textContent)
                )
            );

        } else if (line.trim() === '---') {
            closeLists(0);
            rootElements.push(<hr key={index} className="my-6 border-slate-300 dark:border-slate-700" />);

        } else if (listMatch) {
            const indent = listMatch[1].length;
            const itemContent = listMatch[3];

            closeLists(indent);
            const currentList = listStack.length > 0 ? listStack[listStack.length - 1] : null;

            if (!currentList || indent > currentList.indent) {
                listStack.push({ items: [], indent });
            }

            const newItem = <li key={index} className="my-0.5">{renderLineContent(itemContent)}</li>;
            listStack[listStack.length - 1].items.push(newItem);

        } else {
            closeLists(0);
            if (line.trim()) {
                rootElements.push(
                    <p key={index} className="whitespace-pre-wrap my-1.5 leading-relaxed">
                        {renderLineContent(line)}
                    </p>
                );
            }
        }
    });

    closeLists(0);

    return <>{rootElements}</>;
};

export default MarkdownRenderer;
