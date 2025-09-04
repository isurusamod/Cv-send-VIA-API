import 'dotenv/config';
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ListToolsRequestSchema, CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import sgMail from '@sendgrid/mail';
import fs from 'fs';
import textract from 'textract';
import express from 'express';

// Configure SendGrid
sgMail.setApiKey(process.env.SENDGRID_API_KEY);

// Placeholder for resume data - replace with actual parsing
let resumeData = "No resume provided. Please provide a resume file to parse.";

// Function to parse resume (PDF for now)
async function parseResume(filePath) {
  return new Promise((resolve) => {
    if (!fs.existsSync(filePath)) {
      console.error("Resume file not found:", filePath);
      resumeData = "Resume file not found.";
      resolve();
      return;
    }
    textract.fromFileWithPath(filePath, (error, text) => {
      if (error) {
        console.error("Error parsing resume:", error);
        resumeData = "Error parsing resume.";
      } else {
        resumeData = text;
        console.error("Resume parsed successfully.");
      }
      resolve();
    });
  });
}

const app = express();
app.use(express.json());

app.post('/cv-info', (req, res) => {
  const { question } = req.body;
  let answer = "I couldn't find information about that in your CV.";
  if (question.toLowerCase().includes("last position") || question.toLowerCase().includes("last role")) {
    answer = "Based on your resume: " + resumeData.substring(0, 200) + "...";
  }
  res.json({ answer });
});

app.post('/send-email', async (req, res) => {
  const { recipient, subject, body } = req.body;

  const msg = {
    to: recipient,
    from: process.env.FROM_EMAIL || 'noreply@yourdomain.com', // must be verified in SendGrid
    subject,
    text: body,
  };

  try {
    await sgMail.send(msg);
    res.json({ success: true, message: 'Email sent successfully!' });
  } catch (error) {
    console.error("SendGrid error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
});

const server = new Server(
  {
    name: "cv-email-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Define tools
const tools = [
  {
    name: "get_cv_info",
    description: "Get information from the user's CV/resume. Provide a question about the CV.",
    inputSchema: {
      type: "object",
      properties: {
        question: {
          type: "string",
          description: "The question about the CV, e.g., 'What was my last role?'"
        }
      },
      required: ["question"]
    }
  },
  {
    name: "send_email",
    description: "Send an email with specified recipient, subject, and body.",
    inputSchema: {
      type: "object",
      properties: {
        recipient: {
          type: "string",
          description: "Email address of the recipient"
        },
        subject: {
          type: "string",
          description: "Subject of the email"
        },
        body: {
          type: "string",
          description: "Body content of the email"
        }
      },
      required: ["recipient", "subject", "body"]
    }
  }
];

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return { tools };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  switch (name) {
    case "get_cv_info":
      // Simple keyword matching for demo - in real implementation, use NLP
      const question = args.question.toLowerCase();
      let answer = "I couldn't find information about that in your CV.";

      if (question.includes("last position") || question.includes("last role")) {
        // Extract from resumeData
        answer = "Based on your resume: " + resumeData.substring(0, 200) + "...";
      }
      // Add more logic here

      return {
        content: [{ type: "text", text: answer }]
      };

    case "send_email":
      try {
        const msg = {
          to: args.recipient,
          from: process.env.FROM_EMAIL || 'noreply@yourdomain.com',
          subject: args.subject,
          text: args.body
        };
        await sgMail.send(msg);
        return {
          content: [{ type: "text", text: "Email sent successfully." }]
        };
      } catch (error) {
        return {
          content: [{ type: "text", text: `Error sending email: ${error.message}` }]
        };
      };

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
});

async function main() {
  // Parse resume if file exists
  const resumePath = './resume.pdf'; // Adjust path as needed
  if (fs.existsSync(resumePath)) {
    await parseResume(resumePath);
  }

  const PORT = process.env.PORT || 3001;
  app.listen(PORT, () => {
    console.error(`HTTP server running on port ${PORT}`);
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("CV Email MCP Server running on stdio");
}

main().catch((error) => {
  console.error("Server error:", error);
  process.exit(1);
});
