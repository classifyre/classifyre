
# SaveAssistantChatDto


## Properties

Name | Type
------------ | -------------
`scope` | string
`title` | string
`messages` | Array&lt;object&gt;
`pendingConfirmation` | { [key: string]: any; }

## Example

```typescript
import type { SaveAssistantChatDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "scope": null,
  "title": null,
  "messages": null,
  "pendingConfirmation": null,
} satisfies SaveAssistantChatDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as SaveAssistantChatDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


