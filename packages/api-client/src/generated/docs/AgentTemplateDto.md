
# AgentTemplateDto


## Properties

Name | Type
------------ | -------------
`id` | string
`name` | string
`category` | string
`summary` | string
`description` | string
`eventTypes` | Array&lt;string&gt;
`defaultScopeType` | string
`defaultToolGroups` | Array&lt;string&gt;
`instructions` | string

## Example

```typescript
import type { AgentTemplateDto } from '@workspace/api-client'

// TODO: Update the object below with actual values
const example = {
  "id": null,
  "name": null,
  "category": null,
  "summary": null,
  "description": null,
  "eventTypes": null,
  "defaultScopeType": null,
  "defaultToolGroups": null,
  "instructions": null,
} satisfies AgentTemplateDto

console.log(example)

// Convert the instance to a JSON string
const exampleJSON: string = JSON.stringify(example)
console.log(exampleJSON)

// Parse the JSON string back to an object
const exampleParsed = JSON.parse(exampleJSON) as AgentTemplateDto
console.log(exampleParsed)
```

[[Back to top]](#) [[Back to API list]](../README.md#api-endpoints) [[Back to Model list]](../README.md#models) [[Back to README]](../README.md)


