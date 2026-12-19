
# AssistantChatDto


## Properties

Name | Type
------------ | -------------
`id` | string
`scope` | string
`title` | string
`messages` | Array&lt;object&gt;
`pendingConfirmation` | { [key: string]: any; }
`createdAt` | Date
`updatedAt` | Date

## Example

```typescript
import type { AssistantChatDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "scope": null,
  "title": null,
  "messages": null,
  "pendingConfirmation": null,
  "createdAt": null,
  "updatedAt": null,
} satisfies AssistantChatDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AssistantChatDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


