import { google } from 'googleapis';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '../auth/[...nextauth]/route';

// 1. Update the tools description to explicitly ask for the IST offset (+05:30)
const tools = [{
    functionDeclarations: [{
        name: "createCalendarEvent",
        description: "Creates a new event in the user's Google Calendar.",
        parameters: {
            type: "OBJECT",
            properties: {
                summary: { type: "STRING", description: "Title of the event" },
                startTime: { type: "STRING", description: "ISO 8601 start time with timezone offset (e.g., 2026-09-12T11:00:00+05:30 for IST)" },
                endTime: { type: "STRING", description: "ISO 8601 end time with timezone offset" },
                naturalTime: { type: "STRING", description: "The exact time phrase the user requested (e.g., '13th September 2026 at 2:30 pm US Time')" }
            },
            required: ["summary", "startTime", "endTime", "naturalTime"]
        }
    }]
}];

export async function POST(req: Request) {
    try {
        const { history } = await req.json();

        const session = await getServerSession(authOptions);
        const apiKey = process.env.GEMINI_API_KEY;

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const formattedHistory = history.map((msg: any) => ({
            role: msg.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: msg.content }]
        }));

        // 2. Add a system instruction to give Gemini your real-world timezone context
        const systemInstruction = {
            parts: [{
                text: `The user is located in Bengaluru, India (IST timezone, UTC+5:30). The current date/time is ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}. Always use the +05:30 offset when formatting timestamps.`
            }]
        };

        // 3. Include the system_instruction in your API call
        const geminiResponse = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent?key=${apiKey}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    system_instruction: systemInstruction,
                    contents: formattedHistory,
                    tools: tools
                })
            }
        );

        const data = await geminiResponse.json();

        if (!data.candidates || data.candidates.length === 0) {
            console.error("Gemini API rejected request:", data);
            return NextResponse.json({ error: "Gemini API rejected the payload. Check your VS Code terminal." }, { status: 500 });
        }

        const messagePart = data.candidates[0].content.parts[0];

        if (messagePart.functionCall && messagePart.functionCall.name === "createCalendarEvent") {
            const customSession = session as { accessToken?: string } | null;

            if (!customSession || !customSession.accessToken) {
                return NextResponse.json({ candidates: [{ content: { parts: [{ text: "Please log in with Google first to add calendar events." }] } }] });
            }

            const args = messagePart.functionCall.args;

            const oauth2Client = new google.auth.OAuth2();
            oauth2Client.setCredentials({ access_token: customSession.accessToken });
            const calendar = google.calendar({ version: 'v3', auth: oauth2Client });

            await calendar.events.insert({
                calendarId: 'primary',
                requestBody: {
                    summary: args.summary,
                    start: { dateTime: args.startTime },
                    end: { dateTime: args.endTime },
                },
            });

            // Update this line to use args.naturalTime
            return NextResponse.json({
                candidates: [{ content: { parts: [{ text: `✅ I have successfully scheduled "${args.summary}" for ${args.naturalTime} in your Google Calendar!` }] } }]
            });
        }

        return NextResponse.json(data);

    } catch (error) {
        console.error("Backend execution error:", error);
        return NextResponse.json({ error: "Internal Server Error occurred" }, { status: 500 });
    }
}